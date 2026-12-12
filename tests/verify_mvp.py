#!/usr/bin/env python3
"""BL-121 verify: design T01-T07 + boundary + random vs independent Decimal reference. Runs calc.js via node."""
import json, os, random, subprocess, sys, tempfile
from decimal import Decimal, ROUND_HALF_UP, ROUND_FLOOR

HERE = os.path.dirname(os.path.abspath(__file__))
def rhu(x): return int(Decimal(x).quantize(Decimal(1), rounding=ROUND_HALF_UP))
def fl(x): return int(Decimal(x).to_integral_value(rounding=ROUND_FLOOR))

PREM, FULLP = 17920, 847300
RATIO = dict(PAID=8, QUARTER=7, HALF=6, THREE_QUARTER=5, FULL=4, DEFERMENT=0, UNPAID=0)
PAYQ = dict(PAID=4, QUARTER=3, HALF=2, THREE_QUARTER=1, FULL=0, DEFERMENT=0, UNPAID=0)
NAMES = ['NONE', 'QUARTER', 'HALF', 'THREE_QUARTER', 'FULL']

def salary_income(s, ty):
    if s <= 0: return 0
    if ty == 'R8' and s <= 2200000: d = 740000
    elif s <= 1900000: d = 650000
    elif s <= 3600000: d = fl(Decimal(s) * Decimal('0.3') + 80000)
    elif s <= 6600000: d = fl(Decimal(s) * Decimal('0.2') + 440000)
    elif s <= 8500000: d = fl(Decimal(s) * Decimal('0.1') + 1100000)
    else: d = 1950000
    return max(0, s - d)

def person(p, ty):
    p = p or {}
    inc = p['incomeOverride'] if p.get('incomeOverride') is not None else salary_income(p.get('salary', 0), ty)
    ev = 0 if p.get('unemployed') else inc
    dep, dd, so = p.get('dep', 0), p.get('depDed', 0), p.get('soc', 0)
    if p.get('special') and ev <= 1350000: r = 4
    elif ev <= (dep + 1) * 350000 + 320000: r = 4
    elif ev <= 880000 + dd + so: r = 3
    elif ev <= 1280000 + dd + so: r = 2
    elif ev <= 1680000 + dd + so: r = 1
    else: r = 0
    return r, inc

def ref(i):
    ty = i.get('taxYear', 'R7'); m = i.get('months', 12)
    sr, sinc = person(i['self'], ty)
    rank = sr
    sp = person(i.get('spouse'), ty) if i.get('hasSpouse') else None
    hd = person(i.get('head'), ty) if i.get('selfIsHead') is False else None
    if sp: rank = min(rank, sp[0])
    if hd: rank = min(rank, hd[0])
    ex = NAMES[rank]
    age = i['age']
    de = 20 <= age < 50 and not i.get('isStudent')
    da = de and sr == 4 and (not sp or sp[0] == 4)
    eff = ex if ex != 'NONE' else ('DEFERMENT' if da else 'PAID')
    paid = rhu(Decimal(FULLP) * m / 480)
    ep = rhu(Decimal(FULLP) * m * RATIO[eff] / (8 * 480))
    loss = paid - ep
    mp = rhu(Decimal(PREM) * PAYQ[eff] / 4)
    out = dict(exemptType=ex, effectiveType=eff, deferApproved=da, monthlyPremium=mp, annualPremium=mp * m,
               savedPremium=(PREM - mp) * m, annualPaidPension=paid, annualEffectivePension=ep, annualLossVsPaid=loss,
               selfIncome=sinc)
    if eff != 'PAID':
        tr = Decimal(str(i.get('taxRate', 0.15)))
        cost = (PREM - mp + i.get('surcharge', 0)) * m
        ts = rhu(Decimal(cost) * tr); net = cost - ts
        out.update(cost=cost, taxSaving=ts, net=net)
        if loss > 0:
            out.update(beG=float(rhu(Decimal(cost) * 10 / loss)) / 10, beN=float(rhu(Decimal(net) * 10 / loss)) / 10)
    return out

def run_node(cases):
    with tempfile.NamedTemporaryFile('w', suffix='.json', delete=False) as f:
        json.dump(cases, f); p = f.name
    r = subprocess.run(['node', os.path.join(HERE, '_eval.js'), p], capture_output=True, text=True)
    os.unlink(p)
    if r.returncode: print(r.stderr); sys.exit(2)
    return json.loads(r.stdout)

def flat(o):
    d = dict(exemptType=o['exemptType'], effectiveType=o['effectiveType'], deferApproved=o['deferApproved'],
             monthlyPremium=o['monthlyPremium'], annualPremium=o['annualPremium'], savedPremium=o['savedPremium'],
             annualPaidPension=o['annualPaidPension'], annualEffectivePension=o['annualEffectivePension'],
             annualLossVsPaid=o['annualLossVsPaid'], selfIncome=o['self']['income'])
    t = o['tsuinou']
    if t:
        d.update(cost=t['cost'], taxSaving=t['taxSaving'], net=t['net'])
        if t['breakevenGross'] is not None: d.update(beG=t['breakevenGross'], beN=t['breakevenNet'])
    return d

S = lambda **k: dict(dep=0, depDed=0, soc=0, **k)
T = {
 'T01': (dict(taxYear='R7', months=12, age=28, selfIsHead=True, self=S(salary=1320000), taxRate=0.15),
         dict(exemptType='FULL', effectiveType='FULL', selfIncome=670000, annualEffectivePension=10591, annualLossVsPaid=10592, cost=215040, taxSaving=32256, beG=20.3, beN=17.3)),
 'T02': (dict(taxYear='R8', months=12, age=35, selfIsHead=True, self=S(salary=1410000)),
         dict(exemptType='FULL', effectiveType='FULL', selfIncome=670000, annualEffectivePension=10591)),
 'T03': (dict(taxYear='R7', months=12, age=28, selfIsHead=False, self=S(salary=0), head=dict(salary=5000000, dep=1, depDed=330000, soc=700000), taxRate=0.15),
         dict(exemptType='NONE', deferApproved=True, effectiveType='DEFERMENT', annualEffectivePension=0, annualLossVsPaid=21183, cost=215040, beG=10.2, beN=8.6)),
 'T04': (dict(taxYear='R7', months=12, age=38, selfIsHead=True, hasSpouse=True, self=S(salary=4000000, unemployed=True), spouse=S(salary=1000000)),
         dict(exemptType='FULL', effectiveType='FULL')),
 'T05': (dict(taxYear='R7', months=12, age=42, selfIsHead=True, hasSpouse=True, self=dict(incomeOverride=1750000, dep=1, depDed=330000, soc=200000), spouse=S(salary=0)),
         dict(exemptType='HALF', effectiveType='HALF', monthlyPremium=8960, annualPremium=107520, savedPremium=107520, annualEffectivePension=15887, annualLossVsPaid=5296)),
 'T06': (dict(taxYear='R7', months=12, age=52, selfIsHead=True, self=dict(incomeOverride=1000000, dep=0, depDed=0, soc=150000)),
         dict(exemptType='THREE_QUARTER', deferApproved=False, effectiveType='THREE_QUARTER', monthlyPremium=4480, annualEffectivePension=13239)),
 'T07': (dict(taxYear='R7', months=24, age=34, selfIsHead=True, self=dict(incomeOverride=1300000, special=True, dep=0, depDed=0, soc=0)),
         dict(exemptType='FULL', effectiveType='FULL', annualPaidPension=42365, annualEffectivePension=21183)),
}
# T04: design says self_income=0 (eval income of unemployed); our 'income' output is raw -> check evalIncome separately

def main():
    fails = 0; total = 0
    ids = list(T); res = run_node([T[k][0] for k in ids])
    for k, o in zip(ids, res):
        f = flat(o)
        for key, exp in T[k][1].items():
            total += 1
            if f.get(key) != exp:
                fails += 1; print(f'FAIL {k}.{key}: got {f.get(key)!r} expected {exp!r}')
        if k == 'T04':
            total += 1
            if o['self']['evalIncome'] != 0: fails += 1; print('FAIL T04 evalIncome', o['self']['evalIncome'])
    print(f'design tests: {total} checks, fails={fails}')

    # boundaries: each limit +-1
    cases = []
    for ty in ('R7', 'R8'):
        for dep in (0, 1, 3):
            for soc in (0, 150000):
                dd = 330000 * dep
                for base in (350000 * (dep + 1) + 320000, 880000 + dd + soc, 1280000 + dd + soc, 1680000 + dd + soc, 1350000):
                    for d in (-1, 0, 1):
                        for age in (19, 20, 49, 50):
                            for stu in (False, True):
                                cases.append(dict(taxYear=ty, months=12, age=age, isStudent=stu, selfIsHead=True,
                                                  self=dict(incomeOverride=base + d, dep=dep, depDed=dd, soc=soc, special=(base == 1350000))))
    # salary-deduction boundaries
    for ty in ('R7', 'R8'):
        for s in (0, 1, 1900000, 1900001, 2200000, 2200001, 3600000, 3600001, 6600000, 6600001, 8500000, 8500001, 1320000, 1410000, 1319999, 1410001):
            cases.append(dict(taxYear=ty, months=12, age=30, selfIsHead=True, self=S(salary=s)))
    random.seed(121)
    for _ in range(3000):
        hs = random.random() < 0.5
        c = dict(taxYear=random.choice(['R7', 'R8']), months=random.choice([1, 6, 12, 24, 120, 480, random.randint(1, 480)]),
                 age=random.randint(18, 70), isStudent=random.random() < 0.2, selfIsHead=hs,
                 hasSpouse=random.random() < 0.5, taxRate=random.choice([0, 0.05, 0.15, 0.2, 0.3]),
                 surcharge=random.choice([0, 0, 100, 410]),
                 self=dict(salary=random.randint(0, 9000000), dep=random.randint(0, 3), depDed=random.choice([0, 330000, 660000]), soc=random.choice([0, 100000, 700000]), unemployed=random.random() < 0.1, special=random.random() < 0.1),
                 spouse=dict(salary=random.randint(0, 3000000), dep=0, depDed=0, soc=0),
                 head=dict(salary=random.randint(0, 9000000), dep=random.randint(0, 3), depDed=random.choice([0, 330000]), soc=random.choice([0, 700000])))
        if random.random() < 0.3: c['self']['incomeOverride'] = random.randint(0, 2500000)
        cases.append(c)
    res = run_node(cases); bf = 0
    for c, o in zip(cases, res):
        total += 1
        e = ref(c); f = flat(o)
        for key, v in e.items():
            if key == 'selfIncome': continue
            if f.get(key) != v:
                bf += 1; print('FAIL', key, f.get(key), v, json.dumps(c)[:200]); break
        else:
            if 'selfIncome' in e and f['selfIncome'] != e['selfIncome']:
                bf += 1; print('FAIL income', f['selfIncome'], e['selfIncome'])
    fails += bf
    print(f'boundary+random: {len(cases)} cases, fails={bf}')
    print(f'TOTAL={total} FAIL={fails}')
    sys.exit(1 if fails else 0)

main()
