import fs from 'fs';
const cfg = JSON.parse(fs.readFileSync('config/mercadopago.json', 'utf8')).config;
const token = cfg.accessToken;
const body = {
  items: [{ title: 'init_test', quantity: 1, unit_price: 1000, currency_id: 'COP' }],
  external_reference: 'diag_init_' + Date.now(),
};
const r = await fetch('https://api.mercadopago.com/checkout/preferences', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
  body: JSON.stringify(body),
});
console.log('status:', r.status);
const d = await r.json();
console.log('id:', d.id);
console.log('init_point:', d.init_point);
console.log('sandbox_init_point:', d.sandbox_init_point);
console.log('env:', cfg.env);
