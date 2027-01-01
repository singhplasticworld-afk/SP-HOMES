"""Read-only D1 snapshots: capture once, verify the SAME baseline, never rewrite it."""
import argparse
import hashlib
import json
import sqlite3
from pathlib import Path

ROOT = Path('/app')


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def snapshot():
    for file in (ROOT/'.wrangler/state/v3/d1/miniflare-D1DatabaseObject').glob('*.sqlite'):
        with sqlite3.connect(f'file:{file}?mode=ro', uri=True) as db:
            db.execute('BEGIN')  # One consistent read transaction, including the fixture export.
            if not db.execute("SELECT count(*) FROM sqlite_master WHERE name='operations_state'").fetchone()[0]:
                continue
            revision, payload = db.execute('SELECT revision,payload FROM operations_state WHERE id=1').fetchone()
            state = json.loads(payload)
            names = [r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")]
            hashes = {name: digest(repr(sorted(db.execute('SELECT * FROM "'+name.replace('"','""')+'"').fetchall(), key=repr))) for name in names}
            db.row_factory = sqlite3.Row
            accounts = [dict(r) for r in db.execute("SELECT id,username,firm,contact,city,status,created_at FROM distributors WHERE status='active'")]
            assert len(accounts) == 1 and accounts[0]['firm'] == 'xyz'
            product = next(p for p in state['products'] if p['code'] == 'C310')
            evidence = dict(source=str(file), revision=revision, sha256=digest(payload), enabled=state['discountV2']['enabled'], product=product,
                source_code_hashes={str(p.relative_to(ROOT)): hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted([*ROOT.glob('lib/**/*.ts'), *ROOT.glob('app/**/*.ts'), *ROOT.glob('app/**/*.tsx'), ROOT/'vite.config.ts'])},
                account={'firm': accounts[0]['firm'], 'city': accounts[0]['city']},
                business_hashes={k: digest(json.dumps(state.get(k), sort_keys=True)) for k in ['products','discountV2','orders','stock','discountArchive']},
                so6=[o for o in state['orders'] if o['ref'] == 'SO6'],
                table_hashes={k:v for k,v in hashes.items() if k != '_cf_METADATA'},
                runtime_metadata_hash=hashes.get('_cf_METADATA'))
            assert product['dealerRate'] == 29 and product['pack'] == 288 and evidence['enabled'] is False
            export = dict(revision=revision, state=state, account=accounts[0],
                tally_master=[dict(r) for r in db.execute('SELECT * FROM tally_debtor_master')],
                tally_links=[dict(r) for r in db.execute('SELECT * FROM tally_debtor_links')])
            return evidence, export
    raise AssertionError('No staging operations_state found')


def verify(baseline, current):
    # Exact payload, business/auth tables, Tally links and SO6 are never normalized.
    changed = [k for k in baseline if k != 'runtime_metadata_hash' and baseline[k] != current.get(k)]
    assert not changed, 'Persistent D1/source changed during tests: '+', '.join(changed)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--baseline', type=Path, required=True)
    parser.add_argument('--verify', action='store_true')
    parser.add_argument('--export', type=Path)
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    evidence, export = snapshot()
    if args.verify:
        previous = json.loads(args.baseline.read_text())
        evidence['runtime_metadata_changed'] = previous['runtime_metadata_hash'] != evidence['runtime_metadata_hash']
        if args.output:
            args.output.write_text(json.dumps(evidence, indent=2))
        verify(previous, evidence)
    else:
        # Exclusive creation prevents accidentally replacing an in-flight baseline.
        with args.baseline.open('x') as stream:
            json.dump(evidence, stream, indent=2)
        if args.export:
            with args.export.open('x') as stream:
                json.dump(export, stream)
            args.export.chmod(0o600)
    print(json.dumps({k:evidence[k] for k in ['revision','sha256','enabled']}))
    print('PASS read-only C310 rate29 pack288; business/auth tables='+str(len(evidence['table_hashes'])))