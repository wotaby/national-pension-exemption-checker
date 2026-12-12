(function () {
  'use strict';
  var KEY = 'national_pension_exemption_checker_v1';
  var C = window.PensionCalc;
  var $ = function (id) { return document.getElementById(id); };
  var NUM = ['age', 'months', 'self-salary', 'self-income', 'self-dep', 'self-depDed', 'self-soc',
    'spouse-salary', 'spouse-income', 'head-salary', 'head-income', 'head-dep', 'head-depDed', 'head-soc',
    'premium', 'fullPension', 'taxRate', 'surcharge'];
  var CHK = ['isStudent', 'selfIsHead', 'hasSpouse', 'self-unemployed', 'self-special', 'spouse-unemployed'];
  var SEL = ['taxYear'];
  var DEFAULT = { taxYear: 'R7', age: '28', months: '12', selfIsHead: true, premium: '17920', fullPension: '847300', taxRate: '15', surcharge: '0',
    'self-dep': '0', 'self-depDed': '0', 'self-soc': '0', 'head-dep': '0', 'head-depDed': '0', 'head-soc': '0' };
  var PRESETS = {
    single: { 'self-salary': '1320000', age: '28', selfIsHead: true },
    parent: { 'self-salary': '0', age: '25', selfIsHead: false, 'head-salary': '5000000', 'head-dep': '1', 'head-depDed': '330000', 'head-soc': '700000' },
    unemp: { 'self-salary': '4000000', age: '38', 'self-unemployed': true, selfIsHead: true, hasSpouse: true, 'spouse-salary': '1000000' },
    'single-parent': { 'self-income': '1300000', age: '34', 'self-special': true, selfIsHead: true, months: '24' }
  };

  function yen(n) { return Math.round(n).toLocaleString('ja-JP') + '円'; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function save() {
    try {
      var d = {};
      NUM.concat(SEL).forEach(function (k) { d[k] = $(k).value; });
      CHK.forEach(function (k) { d[k] = $(k).checked; });
      localStorage.setItem(KEY, JSON.stringify(d));
    } catch (e) { /* storage unavailable */ }
  }
  function apply(d) {
    NUM.concat(SEL).forEach(function (k) { $(k).value = (d[k] !== undefined) ? d[k] : ''; });
    CHK.forEach(function (k) { $(k).checked = !!d[k]; });
  }
  function load() {
    var d = null;
    try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { d = null; }
    apply(d && typeof d === 'object' ? d : DEFAULT);
  }
  function n(id) { var v = $(id).value; return v === '' ? 0 : Number(v); }
  function ov(id) { var v = $(id).value; return v === '' ? null : Number(v); }

  function read() {
    return {
      taxYear: $('taxYear').value, age: n('age'), months: n('months'), isStudent: $('isStudent').checked,
      selfIsHead: $('selfIsHead').checked, hasSpouse: $('hasSpouse').checked,
      premium: n('premium'), fullPension: n('fullPension'), taxRate: n('taxRate') / 100, surcharge: n('surcharge'),
      self: { salary: n('self-salary'), incomeOverride: ov('self-income'), dep: n('self-dep'), depDed: n('self-depDed'), soc: n('self-soc'),
        unemployed: $('self-unemployed').checked, special: $('self-special').checked },
      spouse: { salary: n('spouse-salary'), incomeOverride: ov('spouse-income'), unemployed: $('spouse-unemployed').checked, dep: 0, depDed: 0, soc: 0 },
      head: { salary: n('head-salary'), incomeOverride: ov('head-income'), dep: n('head-dep'), depDed: n('head-depDed'), soc: n('head-soc') }
    };
  }

  var WARN = {
    HEAD_WALL_DEFER: '世帯主の所得が基準を超えているため免除は不承認の見込みです。20歳以上50歳未満（非学生）は世帯主の所得を問わない「納付猶予」が通る可能性があります。',
    HEAD_WALL_NO_DEFER: '世帯主の所得が基準を超えているため免除は不承認の見込みで、納付猶予の対象（20歳以上50歳未満・非学生・本人/配偶者が基準内）にも当たりません。',
    PARTIAL_UNPAID: '一部免除（4分の3・半額・4分の1）は、減額後の保険料を期限内に納付して初めて免除期間として有効になります。未納のままだと未納扱いになり、追納もできません。',
    NOT_ELIGIBLE: '所得基準では免除・納付猶予の対象外の見込みです。保険料は全額納付となります。'
  };

  function render() {
    var r = C.calc(read());
    var ok = r.effectiveType !== 'PAID';
    var h = '<div class="main-res ' + (ok ? 'ok' : 'ng') + '"><div class="t">承認見込み：' + esc(r.label) + '</div><div class="kv">' +
      '<span>月額保険料</span><b>' + yen(r.monthlyPremium) + '</b>' +
      '<span>対象' + r.months + 'か月の保険料</span><b>' + yen(r.annualPremium) + '</b>' +
      '<span>全額納付との差（節約額）</span><b>' + yen(r.savedPremium) + '</b>' +
      '<span>老齢年金への反映（全額納付時 ' + yen(r.annualPaidPension) + '/年）</span><b>' + yen(r.annualEffectivePension) + '/年</b>' +
      '<span>全額納付との年金差</span><b>' + yen(r.annualLossVsPaid) + '/年</b></div>' +
      '<div class="kv"><span>本人の審査所得</span><b>' + yen(r.self.evalIncome) + '</b>' +
      (r.spouse ? '<span>配偶者の審査所得</span><b>' + yen(r.spouse.evalIncome) + '</b>' : '') +
      (r.head ? '<span>世帯主の審査所得</span><b>' + yen(r.head.evalIncome) + '</b>' : '') +
      '<span>納付猶予</span><b>' + (r.deferApproved ? '承認見込み' : (r.deferEligible ? '対象外（所得）' : '対象外（年齢・学生）')) + '</b></div></div>';
    $('summary').innerHTML = h;
    $('warnings').innerHTML = r.warnings.map(function (w) { return '<div class="warn">' + esc(WARN[w]) + '</div>'; }).join('') +
      '<div class="warn">過去2年1か月前までさかのぼって申請できますが、病気やケガの初診日・死亡日より後の遡及申請は、障害・遺族基礎年金の納付要件には算入されません。未納のまま放置せず早めに申請してください。</div>';
    $('cmp').querySelector('tbody').innerHTML = r.table.map(function (t) {
      return '<tr' + (t.type === r.effectiveType ? ' class="cur"' : '') + '><td>' + esc(t.label) + '</td><td>' + yen(t.monthly) + '</td><td>' + yen(t.annual) + '</td><td>' + yen(t.pension) +
        '（' + t.ratioNum + '/8）</td><td>' + (t.disability ? '算入される' : '算入されない') + '</td></tr>';
    }).join('');
    var t = r.tsuinou;
    if (!t) { $('tsuinou').innerHTML = '<p>全額納付のため追納はありません。</p>'; return; }
    $('tsuinou').innerHTML = '<div class="kv"><span>追納に必要な額（' + r.months + 'か月）</span><b>' + yen(t.cost) + '</b>' +
      '<span>社会保険料控除による節税見込み</span><b>' + yen(t.taxSaving) + '</b>' +
      '<span>実質負担</span><b>' + yen(t.net) + '</b>' +
      '<span>元本回収年数（税控除前）</span><b>' + (t.breakevenGross === null ? '—' : t.breakevenGross + '年') + '</b>' +
      '<span>元本回収年数（税控除後）</span><b>' + (t.breakevenNet === null ? '—' : t.breakevenNet + '年') + '</b></div>' +
      '<p class="sub2">追納は免除等を受けた月から10年以内。3年度目以降は加算額がかかります（上の「追納加算額」で上書き）。全額免除は国庫負担分で年金が既に1/2反映されているため、納付猶予より回収が遅くなります。</p>';
  }

  function toggle() {
    $('fs-spouse').hidden = !$('hasSpouse').checked;
    $('fs-head').hidden = $('selfIsHead').checked;
  }
  function onChange() { toggle(); save(); render(); }

  function init() {
    load(); toggle(); render();
    var f = $('f');
    f.addEventListener('input', onChange);
    f.addEventListener('change', onChange);
    $('reset').addEventListener('click', function () { apply(DEFAULT); try { localStorage.removeItem(KEY); } catch (e) {} toggle(); render(); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-preset]'), function (b) {
      b.addEventListener('click', function () {
        var d = {}; Object.keys(DEFAULT).forEach(function (k) { d[k] = DEFAULT[k]; });
        var p = PRESETS[b.getAttribute('data-preset')];
        Object.keys(p).forEach(function (k) { d[k] = p[k]; });
        apply(d); toggle(); save(); render();
      });
    });
  }
  init();
})();
