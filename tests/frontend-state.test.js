import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
// Run the browser functions without booting the app or connecting to real accounts.
function browserFunctions(names, globals = {}) {
  const context = vm.createContext(globals);
  for (const name of names) {
    const start = source.search(new RegExp(`^(?:async )?function ${name}\\(`, 'm'));
    assert.notEqual(start, -1, `Function ${name} exists`);
    const body = source.slice(start);
    const end = body.search(/^}/m);
    vm.runInContext(body.slice(0, end + 1), context);
  }
  return context;
}

test('BP factor summary counts only synced active SPL in the selected month without local duplicates', () => {
  const context = browserFunctions(['getLemburBpFactorSummary']);
  const items = [{ work_date: '2026-12-07' }];
  const requests = [
    { source: 'BP_ESS', ess_lembur_id: '77', status: 'APPROVED', total_faktor: 3.5, items },
    { source: 'BP_ESS', ess_lembur_id: '77', status: 'APPROVED', total_faktor: 3.5, items },
    { source: 'BP_ESS', ess_lembur_id: '78', status: 'PENDING', total_faktor: 2, items },
    { source: 'LOCAL', no_registrasi: '77', status: 'PENDING', total_faktor: 3.5, items },
    { source: 'BP_ESS', ess_lembur_id: '79', status: 'DECLINED', total_faktor: 8, items },
    { source: 'BP_ESS', ess_lembur_id: '80', status: 'CANCELED', total_faktor: 8, items },
    { source: 'BP_ESS', ess_lembur_id: '81', status: 'APPROVED', total_faktor: 9, items: [{ work_date: '2026-11-07' }] },
    { source: 'BP_ESS', ess_lembur_id: '82', status: 'PENDING', total_faktor: null, items },
    { source: 'BP_ESS', ess_lembur_id: '83', status: 'PENDING', total_faktor: 4, items: [{ work_date: '2026-12-31' }, { work_date: '2027-01-01' }] },
  ];
  const result = context.getLemburBpFactorSummary(requests, '2026-12');
  assert.equal(result.total, 5.5);
  assert.equal(result.count, 2);
});

test('BP factor distinguishes unavailable values from a genuine zero', () => {
  const context = browserFunctions(['getLemburBpFactorSummary']);
  assert.equal(context.getLemburBpFactorSummary([], '2026-12').total, null);
  const result = context.getLemburBpFactorSummary([
    { source: 'BP_ESS', status: 'APPROVED', total_faktor: 0, items: [{ work_date: '2026-12-07' }] },
  ], '2026-12');
  assert.equal(result.total, 0);
  assert.equal(result.count, 1);
});

test('history labels BP NET, local estimates and saved values accurately', () => {
  const context = browserFunctions(['getLemburFactorLabel']);
  assert.equal(context.getLemburFactorLabel({ source: 'BP_ESS', status: 'APPROVED' }), 'Faktor BP NET');
  assert.equal(context.getLemburFactorLabel({ source: 'LOCAL', status: 'DRAFT' }), 'Estimasi faktor');
  assert.equal(context.getLemburFactorLabel({ source: 'LOCAL', status: 'PENDING' }), 'Faktor tersimpan');
});

function initialData(saved, sts = [{ id: 123 }, { id: 456 }]) {
  const loaded = [];
  const storage = new Map([['st_selected_id', saved]]);
  const context = browserFunctions(['loadInitialData', 'refreshLocalCacheFromServer'], {
    window: { isViewingNonSt: saved === 'non-st' }, console,
    localStorage: { getItem: key => storage.get(key) },
    fetch: async url => ({ ok: true, json: async () => url === '/api/st' ? sts : [] }),
    loadNonStDetail: async () => loaded.push('non-st'),
    loadStDetail: async id => loaded.push(id),
    isStFinished: () => false,
    currentSt: { id: 456 }, cachedStPickerList: [],
    document: { getElementById: () => null },
  });
  return { context, loaded };
}

test('refresh restores Non-ST even when there are no ST records', async () => {
  for (const sts of [[{ id: 123 }], []]) {
    const { context, loaded } = initialData('non-st', sts);
    await context.loadInitialData();
    assert.deepEqual(loaded, ['non-st']);
  }
});

test('refresh restores the specific ST and falls back if it no longer exists', async () => {
  for (const [saved, expected] of [['123', 123], ['999', 123]]) {
    const { context, loaded } = initialData(saved);
    await context.loadInitialData();
    assert.deepEqual(loaded, [expected]);
  }
});

test('background sync keeps Non-ST open instead of loading a stale ST', async () => {
  const { context, loaded } = initialData('non-st');
  await context.refreshLocalCacheFromServer();
  assert.deepEqual(loaded, ['non-st']);
});

function overtime(rows) {
  const sent = [];
  const context = browserFunctions(['lemburTimeToMinutes', 'computeLemburRowMinutes', 'validateLemburRowAttendance', 'saveLemburEditorToServer'], {
    lemburEditorRows: rows, allMasterWos: [],
    showLemburFormFeedback: () => {},
    ensureCustomerEntityInText: text => String(text || '').trim(),
    formatIsoShortId: date => date,
    document: { getElementById: () => ({ value: '' }) },
    fetch: async (url, options) => {
      const body = JSON.parse(options.body);
      sent.push({ url, method: options.method, items: body.items });
      return { ok: true, json: async () => ({ item: { id: sent.length, items: body.items } }) };
    },
  });
  return { context, sent };
}

test('checked blank descriptions are skipped and can be completed and sent later', async () => {
  const complete = { selected: true, work_date: '2026-12-01', keperluan: 'Servis unit', start_time: '17:00', end_time: '19:00' };
  const empty = { selected: true, work_date: '2026-12-02', keperluan: '  ', start_time: 'bad', end_time: '19:00' };
  const locked = { selected: true, already_requested: true, work_date: '2026-12-03', keperluan: 'Sudah terkirim' };
  const unchecked = { selected: false, work_date: '2026-12-04', keperluan: 'Tidak dipilih' };
  const { context, sent } = overtime([complete, empty, locked, unchecked]);
  await context.saveLemburEditorToServer();
  assert.deepEqual(sent[0].items.map(row => row.work_date), ['2026-12-01']);
  assert.equal(empty.already_requested, undefined);
  assert.equal(empty.selected, true);
  complete.already_requested = true;
  empty.keperluan = 'Perbaikan unit';
  empty.start_time = '17:00';
  await context.saveLemburEditorToServer();
  assert.deepEqual(sent[1].items.map(row => row.work_date), ['2026-12-02']);
});

test('all blank descriptions make no request; invalid filled rows still fail validation', async () => {
  const { context, sent } = overtime([{ selected: true, keperluan: ' ' }]);
  await assert.rejects(context.saveLemburEditorToServer(), /uraian|keterangan|keperluan/i);
  assert.equal(sent.length, 0);
  context.lemburEditorRows = [{ selected: true, keperluan: 'Servis unit', start_time: 'bad' }];
  await assert.rejects(context.saveLemburEditorToServer(), /minimal 1 jam/);
  assert.equal(sent.length, 0);
});

test('opening overtime resets to the editor and selects all unsubmitted dates', async () => {
  const rows = [
    { work_date: '2026-12-01', selected: false, keperluan: 'Catatan tetap' },
    { work_date: '2026-12-02', selected: false },
    { work_date: '2026-12-03', selected: false, already_requested: true },
  ];
  const tabs = [];
  const context = browserFunctions(['syncEditorRowsFromMonthCandidates', 'openLemburPage'], {
    lemburEditorRows: rows, lemburSubTab: 'history',
    lemburMonth: '2026-12', lemburRequests: [],
    lemburCandidates: rows.map(row => ({
      work_date: row.work_date, eligible: true,
      existing_request: row.already_requested ? { status: 'PENDING', lembur_id: 7 } : null,
    })),
    document: { getElementById: () => ({ value: '' }) },
    showInlinePage: () => {}, setLemburSubTab: tab => tabs.push(tab),
    loadLemburPageData: async options => context.syncEditorRowsFromMonthCandidates(options),
  });
  await context.openLemburPage();
  assert.deepEqual(tabs, ['ready']);
  assert.deepEqual(Array.from(context.lemburEditorRows, row => row.selected), [true, true, false]);
  assert.equal(context.lemburEditorRows[0].keperluan, 'Catatan tetap');
});
