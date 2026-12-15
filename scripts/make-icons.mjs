import { chromium } from 'playwright-core';
const svg = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<defs><radialGradient id="g" cx="50%" cy="40%" r="70%"><stop offset="0" stop-color="#17583f"/><stop offset="1" stop-color="#0b2d21"/></radialGradient></defs>
<rect width="512" height="512" fill="url(#g)"/>
<circle cx="256" cy="256" r="${200-pad}" fill="none" stroke="#e2b54a" stroke-width="10" stroke-dasharray="30 22" opacity=".85"/>
<text x="256" y="${372-pad/3}" font-size="${380-pad*2}" text-anchor="middle" fill="#e2b54a" font-family="serif">&#9824;</text></svg>`;
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH }); const p = await b.newPage();
for (const [name, size, pad] of [['icon-192.png',192,0],['icon-512.png',512,0],['icon-maskable-512.png',512,40],['apple-touch-icon.png',180,0]]) {
  await p.setViewportSize({width:size,height:size});
  await p.setContent(`<html><body style="margin:0">${svg(pad).replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
  await p.screenshot({path:`public/${name}`, omitBackground:false});
}
await b.close();
