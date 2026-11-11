// Page-world network status bridge. Sends only classified status, never response bodies.
(() => {
  if (window.__FLOW_GOD_EYE_NETWORK_V6__) return;
  window.__FLOW_GOD_EYE_NETWORK_V6__ = true;
  const original = window.fetch;
  if (typeof original !== 'function') return;
  const relevant = url => /flow\.google\.com|labs\.google|flow-content\.google/i.test(url);
  window.fetch = async function(...args) {
    const url = String(typeof args[0] === 'string' ? args[0] : args[0]?.url || '');
    if (!relevant(url)) return original.apply(this,args);
    try {
      const response = await original.apply(this,args);
      const contentType=response.headers.get('content-type')||'';
      if (!/json|text/.test(contentType)) return response;
      response.clone().text().then(body => {
        const text = body.slice(0,600).toLowerCase();
        let code = 'NONE';
        if (/uploads of minors|contains a minor/.test(text)) code='POLICY_MINOR_BLOCK';
        else if (/prominent people|public figures/.test(text)) code='POLICY_PROMINENT_PERSON';
        else if (/unusual activity|too quickly/.test(text)) code='RATE_LIMIT_UNUSUAL_ACTIVITY';
        else if (/violate our policies|unsafe/.test(text)) code='POLICY_GENERAL_BLOCK';
        window.postMessage({source:'flow-god-eye-network-v6',code,status:response.status,eventUtc:new Date().toISOString()},location.origin);
      }).catch(()=>{});
      return response;
    } catch(error) {
      window.postMessage({source:'flow-god-eye-network-v6',code:'NETWORK_ERROR',status:0,eventUtc:new Date().toISOString()},location.origin);
      throw error;
    }
  };
})();
