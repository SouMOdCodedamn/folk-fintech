// Opens the member side. Finance people are taken to their own side unless they came for their own spending (?me).
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
BD.member(document.getElementById('app'), BD.live(BD.config), { own: new URLSearchParams(location.search).has('me'), toFinance: () => location.replace('finance/') });
