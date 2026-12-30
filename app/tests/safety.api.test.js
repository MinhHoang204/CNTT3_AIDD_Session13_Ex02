import {after, before, describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {startServer} from './server-helper.js';

const valid = {roomId: 1, owner: 'Nam', title: 'Họp thử', date: '2030-05-06', startTime: '09:00', endTime: '10:00'};

describe('Booking API safety', () => {
  let server;
  before(async () => {
    server = await startServer();
  });
  after(async () => {
    await server.stop();
  });

  const post = (body) => server.api('/api/bookings', {method: 'POST', body});

  it('rejects a title made of spaces only', async () => {
    assert.equal((await post(JSON.stringify({...valid, title: '   '}))).status, 400);
  });

  it('rejects a date that does not exist', async () => {
    assert.equal((await post(JSON.stringify({...valid, date: '2030-02-31'}))).status, 400);
  });

  it('rejects a room that does not exist', async () => {
    assert.equal((await post(JSON.stringify({...valid, roomId: 9999}))).status, 400);
  });

  it('moves a booking to a free time', async () => {
    assert.equal((await post(JSON.stringify({...valid, date: '2030-05-07'}))).status, 201);
    const list = (await server.api('/api/bookings')).body;
    const target = list.find((booking) => booking.date === '2030-05-07');
    const moved = await server.api(`/api/bookings/${target.id}/reschedule`, {
      method: 'PATCH',
      body: JSON.stringify({startTime: '09:30', endTime: '10:30'}),
    });
    assert.equal(moved.status, 200);
  });

  it('refuses to move a booking onto another one', async () => {
    await post(JSON.stringify({...valid, date: '2030-05-08'}));
    await post(JSON.stringify({...valid, date: '2030-05-08', startTime: '11:00', endTime: '12:00'}));
    const list = (await server.api('/api/bookings')).body;
    const second = list.find((booking) => booking.date === '2030-05-08' && booking.startTime === '11:00');
    const moved = await server.api(`/api/bookings/${second.id}/reschedule`, {
      method: 'PATCH',
      body: JSON.stringify({startTime: '09:30', endTime: '10:30'}),
    });
    assert.equal(moved.status, 409);
  });

  it('returns 400 and stays alive for malformed, empty, null, or missing-field booking bodies', async () => {
    for (const badBody of ['{bad', '', '   ', 'null', '[]', '123', '{}']) {
      const res = await post(badBody);
      assert.equal(res.status, 400);
      assert.ok(res.body.error);
      const health = await server.api('/api/health');
      assert.equal(health.status, 200);
      assert.equal(health.body.ok, true);
    }
  });

  it('returns 400 and stays alive for malformed or non-object cancel bodies and allows empty or {} body', async () => {
    assert.equal((await post(JSON.stringify({...valid, date: '2030-05-09'}))).status, 201);
    const list = (await server.api('/api/bookings')).body;
    const target = list.find((booking) => booking.date === '2030-05-09');
    assert.ok(target);

    for (const badBody of ['{bad', 'null', '[]', '123']) {
      for (const method of ['PATCH', 'POST']) {
        const res = await server.api(`/api/bookings/${target.id}/cancel`, {method, body: badBody});
        assert.equal(res.status, 400);
        assert.ok(res.body.error);
        const health = await server.api('/api/health');
        assert.equal(health.status, 200);
        assert.equal(health.body.ok, true);
      }
    }

    const emptyCancel = await server.api(`/api/bookings/${target.id}/cancel`, {method: 'PATCH', body: ''});
    assert.equal(emptyCancel.status, 200);
    assert.equal(emptyCancel.body.status, 'cancelled');

    const missingFieldsCancel = await server.api('/api/bookings/999999/cancel', {method: 'POST', body: '{}'});
    assert.equal(missingFieldsCancel.status, 404);
    assert.equal((await server.api('/api/health')).status, 200);
  });

  it('returns 400 and stays alive for malformed, empty, null, or missing-field reschedule bodies', async () => {
    assert.equal((await post(JSON.stringify({...valid, date: '2030-05-10'}))).status, 201);
    const list = (await server.api('/api/bookings')).body;
    const target = list.find((booking) => booking.date === '2030-05-10');
    assert.ok(target);

    for (const badBody of ['{bad', '', '   ', 'null', '[]', '123', '{}']) {
      const res = await server.api(`/api/bookings/${target.id}/reschedule`, {
        method: 'PATCH',
        body: badBody,
      });
      assert.equal(res.status, 400);
      assert.ok(res.body.error);
      const health = await server.api('/api/health');
      assert.equal(health.status, 200);
      assert.equal(health.body.ok, true);
    }
  });
});
