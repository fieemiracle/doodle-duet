"""Train the compact on-device CNN. See README for data and command sequence."""
import json, pathlib, sys
import numpy as np
import torch
from torch import nn
import torch.nn.functional as F
from PIL import Image

base = pathlib.Path(__file__).resolve().parents[1]
labels = json.loads((base/'training/labels.json').read_text())
data = pathlib.Path('samples')
finetune = '--art' in sys.argv
device = 'mps' if torch.backends.mps.is_available() else 'cpu'
torch.set_num_threads(4)
torch.manual_seed(45)
print(device, 'finetune',finetune,flush=True)

def block(n, m, reduce=True):
    return [nn.Conv2d(n, m, 3, padding=1), nn.BatchNorm2d(m), nn.ReLU()] + ([nn.MaxPool2d(2)] if reduce else [])

net = nn.Sequential(*block(1,16), *block(16,32), *block(32,48,False), *block(48,64),
                    nn.Flatten(), nn.Linear(576,128),nn.ReLU(),nn.Dropout(.25),nn.Linear(128,len(labels))).to(device)
if finetune:
    net.load_state_dict(torch.load('first.pt', map_location=device, weights_only=True))

def export():
    dest=base/'model'
    layers=[]
    with (dest/'sketch.bin').open('wb') as f:
        for i, layer in enumerate(net):
            if isinstance(layer,nn.Conv2d):
                layer=nn.utils.fuse_conv_bn_eval(layer,net[i+1])
            elif not isinstance(layer,nn.Linear):
                continue
            layers.append(list(layer.weight.shape))
            for a in [layer.weight, layer.bias]:
                a.detach().cpu().numpy().astype('<f4').tofile(f)
    (dest/'sketch.json').write_text(json.dumps(dict(labels=list(labels),layers=layers),ensure_ascii=False))

train, test=[],[]
for i,(name,en) in enumerate(labels.items()):
    if en:
        with (data/(en+'.npy')).open('rb') as file:
            assert np.lib.format.read_magic(file) == (1,0)
            np.lib.format.read_array_header_1_0(file)
            a = np.frombuffer(file.read(1800*784),np.uint8).reshape(-1,28,28)
        train.append((a[:1600],i))
        test.append((a[1600:],i))
    if finetune:
        variants=[]
        for v in range(6):
            img=Image.open(data/(name+str(v)+'.png')).convert('L')
            variants.append(255-np.array(img.resize((28,28),Image.Resampling.LANCZOS)))
        train.append((np.tile(variants,(16 if en else 55,1,1)),i))

def pack(rows):
    return (torch.tensor(np.concatenate([a for a,i in rows]),device=device).unsqueeze(1),
            torch.tensor(np.concatenate([np.full(len(a),i,np.int64) for a,i in rows]),device=device))
x,y=pack(train)
xt,yt=pack(test)
epochs=7 if finetune else 12
batch=384
optim=torch.optim.AdamW(net.parameters(),lr=.001)
schedule=torch.optim.lr_scheduler.OneCycleLR(optim, .0014 if finetune else .003,epochs=epochs,steps_per_epoch=(len(y)+batch-1)//batch,pct_start=.12)
print('samples',len(y),len(yt), flush=True)
for epoch in range(epochs):
    net.train()
    for ids in torch.randperm(len(y),device=device).split(batch):
        z=x[ids].float()/255
        n=len(ids)
        theta=torch.eye(2,3,device=device)[None]+torch.randn(n,2,3,device=device)*.075
        theta[:,0,:]*=torch.sign(torch.randn(n,1,device=device))
        grid=F.affine_grid(theta,z.shape,align_corners=False)
        grid+=F.interpolate(torch.randn(n,2,4,4,device=device)*.034,(28,28),mode='bilinear',align_corners=False).permute(0,2,3,1)
        z=F.grid_sample(z,grid,align_corners=False)
        z=torch.clamp(z*(.85+torch.rand(n,1,1,1,device=device)*.9),0,1)
        logits=net(z)
        loss=F.cross_entropy(logits,y[ids],label_smoothing=.025)
        optim.zero_grad()
        loss.backward()
        optim.step()
        schedule.step()
    net.eval()
    with torch.no_grad():
        pred=torch.cat([net(t.float()/255) for t in xt.split(batch)])
        acc=(pred.argmax(1)==yt).float().mean().item()
        top3=(pred.topk(3)[1]==yt[:,None]).any(1).float().mean().item()
        print(epoch+1,acc,top3,flush=True)
    if not finetune:
        torch.save(net.state_dict(),'first.pt')
    else:
        export()
