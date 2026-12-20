import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateDeliveryFee, googleMapsLink, haversineKm, parseLocationInput } from './delivery';

test('calculateDeliveryFee applies base fare, free km, per-km rate, rounding, and buffer', () => {
  assert.equal(
    calculateDeliveryFee(0, {
      delivery_base_fare: 20,
      delivery_per_km_rate: 10,
      delivery_free_km: 0,
      delivery_buffer_fee: 10,
    }),
    30
  );
  assert.equal(
    calculateDeliveryFee(3.5, {
      delivery_base_fare: 20,
      delivery_per_km_rate: 10,
      delivery_free_km: 1,
      delivery_buffer_fee: 10,
    }),
    55
  );
  assert.equal(
    calculateDeliveryFee(2.34, {
      delivery_base_fare: 20,
      delivery_per_km_rate: 10,
      delivery_free_km: 0,
      delivery_buffer_fee: 10,
    }),
    53
  );
});

test('googleMapsLink formats lat/lng URL cleanly', () => {
  assert.equal(
    googleMapsLink(27.4728, 94.912),
    'https://www.google.com/maps?q=27.4728,94.912'
  );
});

test('haversineKm returns 0 for identical coordinates', () => {
  assert.equal(haversineKm(27.4728, 94.912, 27.4728, 94.912), 0);
});

test('parseLocationInput extracts raw coords, full Google Maps URLs, and short links', () => {
  assert.deepEqual(parseLocationInput('27.4728, 94.9120'), {
    kind: 'coords',
    lat: 27.4728,
    lng: 94.912,
  });
  assert.deepEqual(
    parseLocationInput('https://www.google.com/maps/place/Test/@27.4728,94.912,17z'),
    { kind: 'coords', lat: 27.4728, lng: 94.912 }
  );
  assert.deepEqual(parseLocationInput('https://maps.google.com/?q=27.4728,94.912'), {
    kind: 'coords',
    lat: 27.4728,
    lng: 94.912,
  });
  assert.deepEqual(parseLocationInput('https://maps.app.goo.gl/abc123XYZ'), {
    kind: 'short-url',
    url: 'https://maps.app.goo.gl/abc123XYZ',
  });
  const fullPlus = parseLocationInput('7MVPFW86+4R');
  assert.equal(fullPlus?.kind, 'coords');
  if (fullPlus?.kind === 'coords') {
    assert.ok(Math.abs(fullPlus.lat - 27.4653) < 0.01);
    assert.ok(Math.abs(fullPlus.lng - 94.912) < 0.01);
  }
  const shortPlus = parseLocationInput('FW86+4R Dibrugarh');
  assert.equal(shortPlus?.kind, 'coords');
  if (shortPlus?.kind === 'coords') {
    assert.ok(Math.abs(shortPlus.lat - 27.4653) < 0.01);
    assert.ok(Math.abs(shortPlus.lng - 94.912) < 0.01);
  }
  assert.equal(parseLocationInput('Dibrugarh Assam'), null);
});
