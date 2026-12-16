const icons={
 cup:'<path d="M6 3h12v5c0 5-2.5 8-6 8s-6-3-6-8Zm0 2H2v2q0 5 5 5m11-7h4v2q0 5-5 5M12 16v4m-4 1h8" fill="#ffd254"/>',
 volume:'<path d="M3 9h4l6-5v16l-6-5H3ZM16.5 8q3 4 0 8m3-11q5 7 0 14"/>',
 muted:'<path d="M3 9h4l6-5v16l-6-5H3ZM17 9l5 6m0-6-5 6"/>',
 help:'<path d="M7 8a5 5 0 1 1 8 4q-3 2-3 3.5" stroke-width="3"/><circle cx="12" cy="20" r="1.6" fill="currentColor" stroke="none"/>',
 arrow:'<path d="M4 12h16m-7-7 7 7-7 7" stroke-width="3"/>',
 back:'<path d="M20 12H4m7-7-7 7 7 7" stroke-width="2.6"/>',
 down:'<path d="M6 9l6 6 6-6" stroke-width="2.7"/>',
 close:'<path d="M5 5l14 14M5 19 19 5" stroke-width="2.7"/>',
 mode:'<path d="M7 5h10q4 .2 5 12c.3 4-3 4.2-5 1L15 16H9l-2 2c-2 3.2-5.3 3-5-1Q3 5 7 5Z" fill="#82c5ff"/><path d="M6 11h4m-2-2v4m7-1h.2M18 10h.2"/>',
 topics:'<path d="M2 6q5-2 10 1v14Q7 18 2 20Zm20 0q-5-2-10 1v14q5-3 10-1Z" fill="#ff958b"/><path d="M5 10q2-.5 4 .4M15 10.5q2-1 4-.5"/>',
 time:'<circle cx="12" cy="14" r="8.4" fill="#89e0bb"/><path d="M12 9v5l3 2M10 2h4m-2 1v2m6 2 2-2"/>',
 check:'<path d="m4 12 5 5L20 6" stroke-width="3"/>',
 star:'<path d="m12 2 3 6.2 6.8 1-5 4.9 1.1 6.8-5.9-3.2-6.1 3.2L7 14 2 9.2l7-1Z" fill="#ffd254"/>',
 bulb:'<path d="M9 17C9 14 5 14 5 9a7 7 0 1 1 14 0c0 5-4 5-4 8Z" fill="#ffd355"/><path d="M10 21h4"/>',
 skip:'<path d="m4 5 11 7-11 7Zm15 0v14"/>',
 undo:'<path d="M9 4 3 10l6 6M4 10h10q7 0 7 9"/>',
 redo:'<path d="M15 4l6 6-6 6m5-6H10q-7 0-7 9"/>',
 clear:'<path d="M3 6h18M9 3h6M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
 pen:'<path d="m3 21 1-6L17 2l5 5-13 13Zm11-16 5 5M4 15l5 5"/>',
 bold:'<path d="M4 15 16 3l5 5L9 20H4Z" fill="currentColor"/><path d="m4 20-2 2m9-14 5 5" stroke-width="3"/>',
 eraser:'<path d="M8 21 2 15l12-12 8 8-10 10Zm-1-11 8 8m-3 3h10"/>',
 keyboard:'<rect x="1.5" y="5" width="21" height="14" rx="3"/><path d="M6 10h.1m4 0h.1m4 0h.1m4 0h.1M8 15h8"/>',
 grid:'<path d="M3 3h7v7H3Zm11 0h7v7h-7ZM3 14h7v7H3Zm11 0h7v7h-7Z"/>',
 pause:'<path d="M8 5v14m8-14v14" stroke-width="4"/>',
 play:'<path d="m6 4 13 8-13 8Z" fill="currentColor"/>'
}
export const icon=(name,size=24)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`

const art=(id,vb,html)=>`<svg class="sticker ${id}" viewBox="0 0 ${vb}" aria-hidden="true" stroke="#302c31" stroke-linejoin="round" stroke-linecap="round" fill="none" stroke-width="3.5">${html}</svg>`
export const decorations=`<div class="paper" aria-hidden="true">
${art('plane','184 161','<path d="M5 150c88 19 104-80 62-60s36 68 54-26" stroke-dasharray="7 9" stroke-width="2.8"/><path d="m72 26 105-19-39 74-23-29Z" fill="#fff"/><path d="m110 48 67-41-51 51-17 12Z" fill="#9dcfff"/><path d="m109 70 17-12-7-7Z" fill="#5fa6f0"/>')}
${art('planet','122 100','<g transform="rotate(-29 60 49)"><circle cx="60" cy="49" r="37" fill="#c7acf7"/><path d="M33 36q6-14 25-15" stroke="#fff3ff" stroke-width="5"/><path d="M24 42Q-9 45 6 58C24 70 97 68 114 57q13-11-18-15c44 17-109 17-72 0Z" fill="#ffe177"/><path d="M61 75q9 1 19-6"/></g>')}
${art('heart','84 78','<g transform="rotate(15 40 40)"><path d="M43 70Q-16 43 12 15Q30 1 42 24Q61 0 73 18Q88 40 43 70Z" fill="#ff8986"/><path d="M16 32q-1-8 5-12" stroke="white" stroke-width="5"/></g>')}
${art('bolt','66 90','<path d="M37 4 6 51l23-4-6 38L60 31l-23 5L56 6Z" fill="#ffd34a"/>')}
${art('loop','150 80','<path d="M4 57Q41-4 59 31T35 60Q7 40 85 37T143 5" stroke-width="3.7"/>')}
${art('squig','77 51','<path d="m4 20 8 19L31 9l12 30L62 9l11 27" stroke="#50b599" stroke-width="6"/>')}
${art('xmark','35 35','<path d="m4 13 27 8M13 31l8-27" stroke-width="5"/>')}
</div>`
