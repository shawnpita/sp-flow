async (page) => {
  const fs = require('fs');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => {
    localStorage.setItem('sp_appearance', 'dark');
    localStorage.setItem('sp_projects_meta', JSON.stringify([
      {
        id: 'proj-verify-cs',
        name: 'Studio Session Pro',
        description: 'Studio verification project',
        toolIds: [],
        updatedAt: Date.now()
      }
    ]));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.flow-empty-wordmark', { timeout: 15000 });
  await page.waitForTimeout(700);

  const cdp = await page.context().newCDPSession(page);
  const desktopShot = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('.playwright-cli/turn8-flow-desktop.png', Buffer.from(desktopShot.data, 'base64'));

  const flowCheck = await page.evaluate(() => {
    const wm = document.querySelector('.flow-empty-wordmark');
    const chatSection = document.querySelector('.flow-chat-section');
    const chatLog = document.querySelector('.flow-chat-log');
    const backBtn = document.querySelector('.pg-back-btn');
    const rect = wm ? wm.getBoundingClientRect() : null;
    return {
      text: wm ? wm.textContent.trim() : null,
      hasMisty: wm ? wm.classList.contains('is-misty') : null,
      wordmarkBox: rect ? { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height), right: Math.round(rect.right) } : null,
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      flowScrollbarSection: chatSection ? getComputedStyle(chatSection).scrollbarWidth : null,
      flowScrollbarLog: chatLog ? getComputedStyle(chatLog).scrollbarWidth : null,
      rootScrollbar: getComputedStyle(document.documentElement).scrollbarWidth,
      hasBackBtn: !!backBtn,
      backBtnFilter: backBtn ? (getComputedStyle(backBtn).backdropFilter || getComputedStyle(backBtn).webkitBackdropFilter) : null
    };
  });

  // 2. Navigate to #profile and check scrollbar hiding
  await page.evaluate(() => { window.location.hash = '#profile'; });
  await page.waitForSelector('.pg-profile', { timeout: 15000 });
  await page.waitForTimeout(400);
  const profileCheck = await page.evaluate(() => {
    const pageEl = document.querySelector('.pg-page');
    const prof = document.querySelector('.pg-profile');
    const side = document.querySelector('.pg-profile-side');
    return {
      htmlSb: getComputedStyle(document.documentElement).scrollbarWidth,
      pageSb: pageEl ? getComputedStyle(pageEl).scrollbarWidth : null,
      profileSb: prof ? getComputedStyle(prof).scrollbarWidth : null,
      sideSb: side ? getComputedStyle(side).scrollbarWidth : null
    };
  });

  // 3. Open Workspace with Creative Suite attached & test normal vs fullscreen scrollbars
  await page.evaluate(() => { window.location.hash = '#room/workspace?project=proj-verify-cs'; });
  await page.waitForFunction(() => {
    const sel = document.querySelector('#pg-ws-attach-select');
    if (sel && sel.offsetParent !== null) {
      return Array.from(sel.options).some((o) => /creative suite/i.test(o.textContent || ''));
    }
    return !!document.querySelector('.cs-floating-body');
  }, { timeout: 15000 });
  const csOpt = await page.evaluate(() => {
    const sel = document.querySelector('#pg-ws-attach-select');
    if (!sel) return null;
    const opt = Array.from(sel.options).find((o) => /creative suite/i.test(o.textContent || ''));
    return opt ? opt.value : null;
  });
  if (csOpt) {
    await page.selectOption('#pg-ws-attach-select', csOpt);
    await page.click('#pg-ws-attach-btn');
  }
  await page.waitForSelector('.cs-floating-body', { timeout: 15000 });
  await page.waitForTimeout(500);
  const csNormalSb = await page.evaluate(() => {
    const el = document.querySelector('.cs-floating-body');
    return el ? getComputedStyle(el).scrollbarWidth : null;
  });
  const fsBtn = await page.$('[data-cs-fullscreen]');
  let csFsSb = null;
  if (fsBtn) {
    await fsBtn.click();
    await page.waitForTimeout(300);
    csFsSb = await page.evaluate(() => {
      const el = document.querySelector('.cs-floating-body');
      const ed = document.querySelector('.cs-editor');
      return {
        isFullscreen: ed ? ed.classList.contains('is-fullscreen') : false,
        sb: el ? getComputedStyle(el).scrollbarWidth : null
      };
    });
    await fsBtn.click();
    await page.waitForTimeout(200);
  }

  // 4. Resize to mobile 390x844 and check Flow AI page
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { window.location.hash = '#dev/shawn-chat'; });
  await page.waitForSelector('.flow-empty-wordmark', { timeout: 15000 });
  await page.waitForTimeout(600);
  const mobileShot = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('.playwright-cli/turn8-flow-mobile.png', Buffer.from(mobileShot.data, 'base64'));
  const mobileCheck = await page.evaluate(() => {
    const wm = document.querySelector('.flow-empty-wordmark');
    const rect = wm ? wm.getBoundingClientRect() : null;
    return {
      text: wm ? wm.textContent.trim() : null,
      hasMisty: wm ? wm.classList.contains('is-misty') : null,
      wordmarkBox: rect ? { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height), right: Math.round(rect.right) } : null,
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1
    };
  });

  fs.writeFileSync('.playwright-cli/out.txt', 'JSON_START\n' + JSON.stringify({ flowCheck, profileCheck, csNormalSb, csFsSb, mobileCheck }, null, 2) + '\nJSON_END\n');
  return 'OK';
}
