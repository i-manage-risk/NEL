"""Refresh reported US short positions independently of ETF trading activity."""
import csv
import io
import json
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'outputs/short_interest.json'
FINRA = 'https://api.finra.org/data/group/otcMarket/name/consolidatedShortInterest'
TV = 'https://scanner.tradingview.com/america/scan'


def summarize(rows, float_shares):
    history = []
    for row in sorted(rows, key=lambda x: x['settlementDate']):
        qty = int(row['currentShortPositionQuantity'])
        prior = int(row['previousShortPositionQuantity'] or 0)
        if history and row['stockSplitFlag'] and history[-1]['shares'] and prior:
            factor = prior / history[-1]['shares']
            for record in history:
                record['shares'] = round(record['shares'] * factor)
        if history and prior != history[-1]['shares']:
            # Broken chain, e.g. a recycled ticker or missing observations.
            history = []
        history.append(dict(date=row['settlementDate'], shares=qty))
    current = history[-1]['shares']
    sample = [r['shares'] for r in history[-25:-1]]
    rank = (100 * sum((v < current) + .5 * (v == current) for v in sample)
            / len(sample)) if len(sample) >= 5 else None
    return dict(history=history[-25:], percentile=rank, floatShares=float_shares,
                daysToCover=float(row['daysToCoverQuantity']) if row['daysToCoverQuantity'] else None)


def main():
    client = requests.Session()
    client.mount('https://', HTTPAdapter(max_retries=Retry(total=2, backoff_factor=1,
                 allowed_methods={'POST'}, status_forcelist=[429, 500, 502, 503, 504])))
    pairs = json.loads((ROOT/'outputs/etf_positioning.json').read_text())['pairs']
    names = [p['stock'] for p in pairs if p['stock'].isupper() and ' ' not in p['stock']]
    response = client.post(TV, json={'markets':['america'], 'columns':['name','float_shares_outstanding'],
        'filter':[{'left':'type','operation':'equal','right':'stock'},
                  {'left':'name','operation':'in_range','right':names}], 'range':[0,500]}, timeout=30)
    response.raise_for_status()
    floats = {item['d'][0]:item['d'][1] for item in response.json()['data']
              if item['s'].split(':')[0] in ('NYSE','NASDAQ','AMEX')}
    if not floats:
        raise ValueError('No listed stocks found')
    response = client.post(FINRA, json={'domainFilters':[{'fieldName':'symbolCode','values':sorted(floats)}],
        'compareFilters':[{'compareType':'GTE','fieldName':'settlementDate',
                           'fieldValue':str(date.today()-timedelta(days=450))}], 'limit':5000}, timeout=45)
    response.raise_for_status()
    records = list(csv.DictReader(io.StringIO(response.text)))
    if not records or len(records)>=5000:
        raise ValueError('Incomplete FINRA response')
    old = json.loads(OUT.read_text()) if OUT.exists() else {}
    stocks = {k:v for k,v in old.get('stocks',{}).items() if k in names}
    for ticker, shares in floats.items():
        rows = [r for r in records if r['symbolCode']==ticker]
        if not rows:
            continue
        entry = summarize(rows, shares)
        if ticker not in stocks or entry['history'][-1]['date'] >= stocks[ticker]['history'][-1]['date']:
            stocks[ticker] = entry
        print(ticker, shares, len(entry['history']), entry['history'][-1],entry['percentile'])
    if stocks and stocks!=old.get('stocks'):
        payload = dict(generatedAt=datetime.now(timezone.utc).isoformat(),stocks=stocks)
        temp = OUT.with_suffix('.tmp')
        temp.write_text(json.dumps(payload, allow_nan=False, separators=(',',':'))+'\n')
        temp.replace(OUT)


if __name__ == '__main__':
    main()
