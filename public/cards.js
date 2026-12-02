// Share-card generator: renders a stat card to canvas and downloads a PNG.

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawShareCard(canvas, { label, stat, caption }) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0a0e14');
  bg.addColorStop(1, '#131d2f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // subtle grid
  ctx.strokeStyle = 'rgba(56,189,248,0.06)';
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 60) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  }
  for (let y = 0; y < H; y += 60) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }

  // accent bar
  const g = ctx.createLinearGradient(0, 0, 260, 0);
  g.addColorStop(0, '#4ade80');
  g.addColorStop(1, '#38bdf8');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, 8);

  ctx.fillStyle = '#7d8ea8';
  ctx.font = '600 22px Menlo, monospace';
  ctx.fillText('TREASURY DESK', 60, 84);

  ctx.fillStyle = '#7d8ea8';
  ctx.font = '500 24px system-ui, sans-serif';
  ctx.fillText(label, 60, 200);

  ctx.fillStyle = '#dbe4f0';
  ctx.font = '700 130px Menlo, monospace';
  ctx.fillText(stat, 56, 360);

  ctx.fillStyle = '#dbe4f0';
  ctx.font = '400 30px system-ui, sans-serif';
  wrapText(ctx, caption, 60, 440, W - 120, 42);

  ctx.fillStyle = '#7d8ea8';
  ctx.font = '500 20px Menlo, monospace';
  ctx.fillText('Data: CoinGecko API  ·  treasury-desk', 60, H - 48);
}

function wrapText(ctx, text, x, y, maxW, lineH) {
  const words = String(text).split(' ');
  let line = '';
  let yy = y;
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, yy);
      line = w;
      yy += lineH;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, yy);
}

export function downloadCanvas(canvas, filename) {
  const a = document.createElement('a');
  a.download = filename;
  a.href = canvas.toDataURL('image/png');
  a.click();
}