// 首页单元卡：主标题（Unit 1）+ 副标（主题），字号跟着卡高走
function drawUnitCard(rect, main, sub, enabled) {
  ctx.fillStyle = enabled ? '#ff7a18' : '#cfcfcf';
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 18);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 18);
  ctx.stroke();

  const cx = rect.x + rect.w / 2;
  const maxTW = rect.w - 20;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let ts = Math.min(34, rect.h * 0.30, rect.w * 0.26);
  ctx.font = 'bold ' + Math.floor(ts) + 'px sans-serif';
  const tw = measureTextCached(main);
  if (tw > maxTW) {
    ts = Math.max(13, Math.floor(ts * maxTW / tw));
    ctx.font = 'bold ' + ts + 'px sans-serif';
  }
  ctx.fillStyle = enabled ? '#ffffff' : '#5f5f5f';
  ctx.fillText(main, cx, rect.y + rect.h * (sub ? 0.38 : 0.5));

  if (sub) {
    let ss = Math.min(14, rect.h * 0.135, rect.w * 0.095);
    ctx.font = ss + 'px sans-serif';
    const sw = measureTextCached(sub);
    if (sw > maxTW) {
      ss = Math.max(9, Math.floor(ss * maxTW / sw));
    }
    ctx.font = ss + 'px sans-serif';
    ctx.fillStyle = enabled ? 'rgba(255,255,255,0.92)' : '#6f6f6f';
    let text = sub;
    // 副标超宽时按字截断加省略号，避免缩成蚂蚁字
    while (measureTextCached(text) > maxTW && text.length > 3) {
      text = text.slice(0, text.length - 2);
    }
    if (text !== sub) text = text.slice(0, Math.max(1, text.length - 1)) + '…';
    ctx.fillText(text, cx, rect.y + rect.h * 0.70);
  }
}

function drawNav() {
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // 标题：随屏宽自适应
  let titleSize = Math.min(42, W * 0.108);
  ctx.font = 'bold ' + titleSize + 'px sans-serif';
  let tW = measureTextCached('字母拼拼');
  if (tW > W * 0.92) titleSize = Math.floor(titleSize * (W * 0.92) / tW);
  ctx.font = 'bold ' + titleSize + 'px sans-serif';
  ctx.fillStyle = '#5a2d00';
  ctx.fillText('字母拼拼', W / 2, H * 0.072);

  const sub = '听音找字母 · 选单元拼单词';
  let subSize = Math.min(18, W * 0.046);
  ctx.font = subSize + 'px sans-serif';
  let sW = measureTextCached(sub);
  if (sW > W * 0.9) subSize = Math.floor(subSize * (W * 0.9) / sW);
  ctx.font = subSize + 'px sans-serif';
  ctx.fillStyle = '#8a5a2b';
  ctx.fillText(sub, W / 2, H * 0.122);

  const cardW = Math.min(360, W - 32);
  const colGap = 10;
  const tileW = (cardW - colGap) / 2;
  const rowGap = 8;
  const labelH = 24;
  const chipH = 32;
  const chipGap = 6;
  const findH = 74;                     // 听音找字母一排卡的高度
  const leftX = W / 2 - cardW / 2;
  const bottomPad = 12;

  const book = BOOKS[navBookId || currentGradeId] || BOOK;
  const units = book.chapters || [];
  const unitRows = Math.max(1, Math.ceil(units.length / 2));

  let y = H * 0.152;

  function groupLabel(text, right) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold ' + Math.min(15, W * 0.038) + 'px sans-serif';
    ctx.fillStyle = '#a06a33';
    ctx.fillText(text, leftX + 4, y + labelH / 2);
    if (right) {
      ctx.textAlign = 'right';
      ctx.font = Math.min(13, W * 0.033) + 'px sans-serif';
      ctx.fillStyle = '#b99274';
      ctx.fillText(right, leftX + cardW - 4, y + labelH / 2);
    }
    y += labelH;
  }

  const findModes = [
    { key: 'drop', title: '字母掉落', sub: '听音，抢点字母', enabled: FIND_LETTER_ENABLED },
    { key: 'dot', title: '字母点点', sub: '限时，清空整屏', enabled: FIND_LETTER_ENABLED }
  ];

  navCards = [];
  groupLabel('听音找字母', '最高 ' + best + ' / ' + dotBest);
  findModes.forEach((m, i) => {
    const rect = { x: leftX + i * (tileW + colGap), y: y, w: tileW, h: findH };
    navCards.push({ rect: rect, key: m.key });
    drawTileCard(rect, m.title, m.enabled ? m.sub : '暂未开放', m.enabled);
  });
  y += findH + 14;

  groupLabel('拼单词', shortGrade(GRADES.find((g) => g.id === (navBookId || currentGradeId)).title));

  // 册次选择条：年级放在首页，选完直接在下面点单元
  const chipW = (cardW - chipGap * (GRADES.length - 1)) / GRADES.length;
  navBookChips = [];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  GRADES.forEach((g, i) => {
    const rect = { x: leftX + i * (chipW + chipGap), y: y + 2, w: chipW, h: chipH };
    navBookChips.push({ rect: rect, id: g.id });
    const on = g.id === (navBookId || currentGradeId);
    roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 12);
    if (on) {
      ctx.fillStyle = '#ff7a18';
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255,122,24,0.38)';
      roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 12);
      ctx.stroke();
    }
    ctx.fillStyle = on ? '#ffffff' : '#a06a33';
    let cs = Math.min(15, chipW * 0.36);
    ctx.font = 'bold ' + Math.floor(cs) + 'px sans-serif';
    const cw = measureTextCached(shortGrade(g.title));
    if (cw > rect.w - 10) {
      cs = Math.max(10, Math.floor(cs * (rect.w - 10) / cw));
      ctx.font = 'bold ' + cs + 'px sans-serif';
    }
    ctx.fillText(shortGrade(g.title), rect.x + rect.w / 2, rect.y + rect.h / 2 + 0.5);
  });
  y += chipH + 8;

  // 单元卡：点进去才是八种练习模式
  const avail = H - y - bottomPad;
  const unitH = Math.max(64, Math.min(140, Math.floor((avail - (unitRows - 1) * rowGap) / unitRows)));
  units.forEach((ch, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const rect = {
      x: leftX + col * (tileW + colGap),
      y: y + row * (unitH + rowGap),
      w: tileW,
      h: unitH
    };
    navCards.push({ rect: rect, key: 'unit', id: ch.id, enabled: true });
    const t = splitUnitTitle(ch.name);
    drawUnitCard(rect, t.main, t.sub, true);
  });
}

