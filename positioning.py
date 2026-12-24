"""Official CFTC Legacy Futures Only, using a uniform five-year COT index."""
from __future__ import annotations
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
import requests

from cot_release_dates import stamp_market

ROOT = Path(__file__).resolve().parent
ENDPOINT = 'https://publicreporting.cftc.gov/resource/6dca-aqww.json'
MARKETS = {
    '124603': ('Dow Jones', 'DIA', 'Equity index'),
    '020601': ('30-year Treasury bond', 'TLT', 'Fixed income'),
    '043602': ('10-year Treasury note', 'IEF', 'Fixed income'),
    '044601': ('5-year Treasury note', 'IEI', 'Fixed income'),
    '042601': ('2-year Treasury note', 'SHY', 'Fixed income'),
    '075651': ('Palladium', 'PALL', 'Metals'),
    '076651': ('Platinum', 'PPLT', 'Metals'),
    '022651': ('Heating oil', 'UHN', 'Energy'),
    '111659': ('RBOB gasoline', 'UGA', 'Energy'),
    '098662': ('US Dollar Index', 'UUP', 'Currencies'),
    '099741': ('Euro', 'FXE', 'Currencies'),
    '097741': ('Japanese yen', 'FXY', 'Currencies'),
    '177741': ('Solana', 'SOL', 'Crypto'),
    '13874A': ('S&P 500', 'SPY', 'Equity index'),
    '209742': ('Nasdaq 100', 'QQQ', 'Equity index'),
    '239742': ('Russell 2000', 'IWM', 'Equity index'),
    '088691': ('Gold', 'GLD', 'Metals'),
    '084691': ('Silver', 'SLV', 'Metals'),
    '085692': ('Copper', 'CPER', 'Metals'),
    '067651': ('WTI crude oil', 'USO', 'Energy'),
    '023651': ('Natural gas', 'UNG', 'Energy'),
    '133741': ('Bitcoin', 'IBIT', 'Crypto'),
    '146021': ('Ether', 'ETHA', 'Crypto'),
}
PARTICIPANTS = {'commercials': 'comm', 'large': 'noncomm', 'small': 'nonrept'}
LOOKBACK_REPORTS = 260
CHART_HISTORY_REPORTS = 260
INDEX_WINDOWS = {'1y': 52, '2y': 104, '3y': 156, '5y': LOOKBACK_REPORTS}
# Keep prior observations so every displayed historical index still has its own
# five-year window behind it. This is not the index calculation itself.
FETCH_HISTORY_WEEKS = 11 * 52

def range_index(values, length=LOOKBACK_REPORTS):
    if len(values) < length:
        return None
    window = values[-length:]
    low, high = min(window), max(window)
    return round(100 * (window[-1] - low) / (high - low), 2) if high != low else None

def build_market(code, rows):
    name, etf, group = MARKETS[code]
    dates = [row['report_date_as_yyyy_mm_dd'][:10] for row in rows]
    if len(set(dates)) != len(dates):
        raise ValueError(f'Duplicate reports for {code}')
    history = []
    ordered_dates = sorted(datetime.fromisoformat(day).date() for day in dates)
    for i, row in enumerate(sorted(rows, key=lambda r: r['report_date_as_yyyy_mm_dd'])):
        cutoffs = {window: ordered_dates[i] - timedelta(weeks=weeks) for window, weeks in INDEX_WINDOWS.items()}
        participants = {}
        for key, prefix in PARTICIPANTS.items():
            long = int(row[f'{prefix}_positions_long_all'])
            short = int(row[f'{prefix}_positions_short_all'])
            net = long - short
            indices = {}
            for window, cutoff in cutoffs.items():
                values = [entry['participants'][key]['net'] for day, entry in zip(ordered_dates, history) if day > cutoff]
                indices[window] = range_index([*values, net], len(values) + 1) if ordered_dates[0] <= cutoff + timedelta(days=7) else None
            participants[key] = {
                'long': long, 'short': short, 'net': net,
                # Kept for compatibility with older dashboard clients.
                'index': indices['5y'], 'indices': indices,
                'netPctOI': round(100 * net / int(row['open_interest_all']), 2) if int(row['open_interest_all']) else None
            }
        if sum(item['net'] for item in participants.values()) != 0:
            raise ValueError(f'Position balance failed for {code}')
        history.append({'date': row['report_date_as_yyyy_mm_dd'][:10], 'participants': participants})
    return {'name': name, 'etf': etf, 'group': group, 'code': code, 'contract': rows[-1]['market_and_exchange_names'] if rows else '', 'history': history, 'reports': len(rows)}

def main():
    start = (datetime.now(timezone.utc) - timedelta(weeks=FETCH_HISTORY_WEEKS)).date().isoformat()
    codes = ','.join(f"'{code}'" for code in MARKETS)
    columns = ['market_and_exchange_names','cftc_contract_market_code','report_date_as_yyyy_mm_dd','open_interest_all','futonly_or_combined']
    columns += [f'{prefix}_positions_{side}_all' for prefix in PARTICIPANTS.values() for side in ['long','short']]
    response = requests.get(ENDPOINT, params={'$select': ','.join(columns), '$where': f"cftc_contract_market_code in ({codes}) AND report_date_as_yyyy_mm_dd >= '{start}T00:00:00'", '$order': 'report_date_as_yyyy_mm_dd ASC', '$limit': 50000}, timeout=60)
    response.raise_for_status()
    rows = response.json()
    if not rows or any(row['futonly_or_combined'] != 'FutOnly' for row in rows):
        raise ValueError('Missing or unexpected official report type')
    markets = [stamp_market(build_market(code, [row for row in rows if row['cftc_contract_market_code'] == code])) for code in MARKETS]
    if any(not market['history'] for market in markets):
        raise ValueError('Missing CFTC market; preserve previous complete dataset')
    payload = {'source': ENDPOINT, 'fetchedAt': datetime.now(timezone.utc).isoformat(), 'lookback': LOOKBACK_REPORTS, 'indexWindows': INDEX_WINDOWS, 'contextLookback': CHART_HISTORY_REPORTS, 'reportType': 'Legacy futures only', 'markets': markets}
    target = ROOT / 'outputs' / 'positioning.json'
    temp = target.with_suffix('.tmp')
    temp.write_text(json.dumps(payload, separators=(',', ':'), allow_nan=False))
    temp.replace(target)
    print(f'Official CFTC: {len(markets)} markets, latest report {max(m["history"][-1]["date"] for m in markets)}')

if __name__ == '__main__':
    main()
