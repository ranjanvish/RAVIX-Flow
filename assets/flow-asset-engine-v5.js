(() => {
  if (globalThis.__flowAssetEngineV5Loaded) return;
  globalThis.__flowAssetEngineV5Loaded = true;
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const all = (root = document) => {
    const found = [];
    const visit = node => {
      for (const el of node.querySelectorAll('*')) {
        found.push(el);
        if (el.shadowRoot) visit(el.shadowRoot);
      }
    };
    visit(root);
    return found;
  };
  const visible = el => {
    if (!el?.isConnected) return false;
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    return r.width > 6 && r.height > 6 && r.left < innerWidth && r.top < innerHeight &&
      r.right > 0 && r.bottom > 0 && s.display !== 'none' && s.visibility !== 'hidden' && s.opacity !== '0';
  };
  const label = el => (el.getAttribute?.('aria-label') || el.getAttribute?.('title') || el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const control = el => el?.closest?.('button,[role="button"],[role="menuitem"],[role="tab"],md-filled-button,md-text-button') || el;
  const named = (name, root = document) => all(root).map(control).filter((el, i, a) => a.indexOf(el) === i && visible(el) && label(el) === name.toLowerCase());
  const click = async el => {
    el = control(el);
    if (!visible(el) || el.disabled || el.getAttribute('aria-disabled') === 'true') throw Error('Flow control unavailable');
    el.scrollIntoView({block:'center',inline:'center'});
    const r = el.getBoundingClientRect();
    const reply = await chrome.runtime.sendMessage({type:'FLOW_TRUSTED_CLICK',x:r.left+r.width/2,y:r.top+r.height/2});
    if (!reply?.ok) throw Error(reply?.error || 'Trusted click failed');
  };
  const setInput = (el, value) => {
    el.focus();
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    el.dispatchEvent(new InputEvent('input',{bubbles:true,composed:true,inputType:'insertText',data:value}));
    el.dispatchEvent(new Event('change',{bubbles:true,composed:true}));
  };
  let consentBusy = false, pendingAdd = 0;
  const consent = async () => {
    if (consentBusy) return null;
    const dialogs = all().filter(el => visible(el) && (el.matches?.('[role="dialog"],[aria-modal="true"],mat-dialog-container') || /rights to use this image/i.test(label(el)) && el.querySelector?.('button')));
    const dialog = dialogs.find(el => /rights to use this image/i.test(el.innerText || el.textContent || ''));
    const agree = dialog && named('i agree',dialog)[0];
    if (agree) {
      consentBusy = true;
      try { await click(agree); pendingAdd = Date.now() + 5000; return 'CLICKED_I_AGREE'; }
      finally { await sleep(700); consentBusy = false; }
    }
    if (pendingAdd > Date.now()) {
      const add = named('add to prompt').find(el => !el.closest('[role="dialog"],[aria-modal="true"]'));
      if (add) { pendingAdd = 0; await click(add); return 'CLICKED_ADD_TO_PROMPT'; }
    }
    return null;
  };
  setInterval(() => { void consent().catch(() => {}); }, 300);
  const card = name => {
    if (!name) throw Error('asset_name is required');
    const match = all().find(el => visible(el) && el.children.length === 0 && (el.innerText || el.textContent || '').trim().toLowerCase() === name.toLowerCase());
    const result = match?.closest('[class*="card"],[class*="asset"],[role="listitem"],[role="group"]');
    if (!result) throw Error('Asset card not found: ' + name);
    return result;
  };
  const cardAction = async (assetName, action, newName) => {
    const target = card(assetName);
    target.dispatchEvent(new MouseEvent('mouseover',{bubbles:true}));
    await sleep(200);
    const more = all(target).map(control).find(el => visible(el) && /^(more|more options|more_vert|⋮)$/i.test(label(el)));
    if (!more) throw Error('Asset More button not found');
    await click(more); await sleep(250);
    const option = named(action === 'rename' ? 'rename' : action === 'animate' ? 'animate' : 'add to prompt')[0];
    if (!option) throw Error('Asset menu option not found: ' + action);
    await click(option);
    if (action !== 'rename') return {ok:true,action,asset:assetName};
    if (!newName?.trim()) throw Error('new_name is required');
    await sleep(250);
    const input = all(target).find(el => el.tagName === 'INPUT' && visible(el)) || all().find(el => el.tagName === 'INPUT' && visible(el) && (el.value === assetName || /rename/i.test(el.getAttribute('aria-label') || '')));
    if (!input) throw Error('Rename input not found');
    setInput(input,newName.trim());
    const row = input.parentElement?.parentElement || input.parentElement;
    const tick = all(row).map(control).find(el => visible(el) && /^(check|done|✓|save|confirm)$/i.test(label(el)));
    if (!tick) throw Error('Rename save button not found');
    await click(tick);
    return {ok:true,action:'renamed',asset:assetName,new_name:newName.trim()};
  };
  const tag = async (sourceTab, assetName) => {
    const ingredientCount=()=>[...document.querySelectorAll('button,[role="button"]')].filter(el=>visible(el)&&/^ingredient$/i.test(el.getAttribute('aria-label')||'')).length;
    const before=ingredientCount();
    sourceTab = (sourceTab || 'all').toLowerCase();
    if (sourceTab === 'card_menu') return cardAction(assetName,'add_to_prompt');
    if (!['all','images','characters','uploads'].includes(sourceTab)) throw Error('Invalid source_tab');
    let search = all().find(el => visible(el) && /search assets/i.test(el.placeholder || ''));
    if (!search) {
      const pluses = [...new Set(all().map(control))].filter(el => visible(el) && label(el)==='add ingredients to the prompt box');
      if(pluses.length!==1) throw Error('Ingredient picker control missing or ambiguous');
      const plus=pluses[0];
      if (!plus) throw Error('Asset picker button not found');
      await click(plus); await sleep(350);
    }
    const tab = all().map(control).find(el => visible(el) && el.getAttribute('role')==='tab' && (label(el)===sourceTab || label(el).endsWith(' '+sourceTab)));
    if (!tab) throw Error('Asset tab not found: ' + sourceTab);
    await click(tab); await sleep(250);
    search = all().find(el => visible(el) && /search assets/i.test(el.placeholder || ''));
    if (assetName && search) { setInput(search,assetName); await sleep(350); }
    if (!assetName) throw Error('asset_name is required');
    const matches=all().filter(el=>visible(el)&&el.getAttribute('role')==='option' && new RegExp('^'+assetName.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?:\\s+(?:character|image|video))?$','i').test(label(el)));
    if(matches.length!==1) throw Error(matches.length?'Ambiguous asset: '+assetName:'Asset not found: '+assetName);
    const item=matches[0];
    if (!item) throw Error('Asset not found: ' + assetName);
    await click(item); await sleep(350);
    if (await consent() === 'CLICKED_I_AGREE') await sleep(500);
    if(ingredientCount()>before) return {ok:true,source_tab:sourceTab,asset:assetName,attachment_verified:true};
    const add = named('add to prompt')[0];
    if (!add) throw Error('Add to prompt button not found');
    await click(add);
    await sleep(350);
    if(ingredientCount()<=before) throw Error('Attachment not confirmed; inspect picker before retrying');
    return {ok:true,source_tab:sourceTab,asset:assetName,attachment_verified:true};
  };
  globalThis.__flowAssetEngineV5 = {handleRightsModalAndAddToPrompt:consent,executeCardMenuAction:cardAction,tagAssetFromFlowSource:tag};
  chrome.runtime.onMessage.addListener((msg, _sender, respond) => {
    if (msg?.type !== 'flow-asset:action') return false;
    const task = msg.action === 'rename' ? cardAction(msg.asset_name,'rename',msg.new_name)
      : msg.action === 'animate' ? cardAction(msg.asset_name,'animate') : tag(msg.source_tab,msg.asset_name);
    task.then(respond).catch(error => respond({ok:false,error:String(error)}));
    return true;
  });
})();
