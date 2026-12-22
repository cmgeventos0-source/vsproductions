import fs from 'fs';
const cfg = JSON.parse(fs.readFileSync('config/mercadopago.json', 'utf8')).config;
const token = cfg.accessToken;
const body = {
  items: [{ title: 'test', quantity: 1, unit_price: 1000, currency_id: 'COP' }],
  external_reference: 'diag_test_' + Date.now(),
};
const r = await fetch('https://api.mercadopago.com/checkout/preferences', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
  body: JSON.stringify(body),
});
console.log('status:', r.status);
const t = await r.text();
console.log('response:', t.slice(0, 300));
