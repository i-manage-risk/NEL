"""Discover and rank active 2x and 3x long/inverse ETF pairs from completed daily bars."""
from datetime import datetime, timedelta
from pathlib import Path
import json
import sys
import re
import requests

import pandas as pd
import yfinance as yf

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from scripts.run_after_close import NY_TZ, nyse_holidays

def latest_close(now):
    day = now.date()
    if now.hour < 17:
        day -= timedelta(days=1)
    while day.weekday() >= 5 or day in nyse_holidays(day.year):
        day -= timedelta(days=1)
    return day

MIN_DAILY_SHARES = 480_000
MIN_DAILY_DOLLARS = 25_000_000
# Read vendor leverage IDs from known products on every scan.
REFERENCE_FUNDS = {'QLD': 2, 'QID': -2, 'TQQQ': 3, 'SQQQ': -3}
BENCHMARKS = {
    'NASDAQ 100 Index': 'QQQ', 'S&P 500': 'SPY', 'Russell 2000': 'IWM',
    'DJ Industrial Average': 'DIA', 'S&P Technology Select Sector': 'XLK',
    'NYSE Semiconductor Index': 'Semiconductors', 'FTSE China 50': 'FXI',
    'ICE BofA US Treasury Bond (20+ Y)': 'TLT', 'Bloomberg Natural Gas': 'Natural gas',
    'Bloomberg Gold Subindex': 'Gold', 'Dow Jones-UBS Silver Sub-Index': 'Silver',
    'MarketVector Global Gold Miners Index': 'Gold miners',
    'S&P Financial Select Sector': 'XLF', 'S&P Energy Select Sector': 'XLE',
    'S&P Real Estate Select Sector': 'XLRE', 'S&P Biotechnology Select Industry': 'XBI',
}
PRICE_SYMBOLS = {'SK Hynix': '000660.KS', 'Bitcoin': 'BTC-USD', 'Ether': 'ETH-USD',
                 'Natural gas': 'NG=F', 'Gold': 'GC=F', 'Silver': 'SI=F'}
ALIASES = {'Tesla': 'TSLA', 'SpaceX': 'SPCX', 'Anthropic': 'ANT', 'NVIDIA': 'NVDA',
           'SK Hynix': 'SK Hynix', 'Bitcoin': 'Bitcoin', 'Ether': 'Ether'}


def discover(mapping, day):
    columns = ['name', 'description', 'typespecs', 'time', 'volume', 'leverage', 'index_tracked']
    response = requests.post('https://scanner.tradingview.com/america/scan', json={
        'markets': ['america'], 'options': {'lang': 'en'}, 'columns': columns,
        'filter': [{'left': 'type', 'operation': 'equal', 'right': 'fund'}],
        'range': [0, 20000],
    }, timeout=40)
    response.raise_for_status()
    payload = response.json()
    if len(payload['data']) != payload['totalCount']:
        raise RuntimeError('Incomplete fund listing')
    funds = [dict(zip(columns, item['d'])) for item in payload['data']]
    leverage = {f['leverage']: REFERENCE_FUNDS[f['name']] for f in funds if f['name'] in REFERENCE_FUNDS}
    if len(leverage) != 4 or None in leverage:
        raise RuntimeError('Cannot identify leveraged fund categories')
    known = {ticker: stock for stock, sides in mapping.items() for names in sides.values() for ticker in names}
    groups = {}
    for fund in funds:
        symbol, description = fund['name'], fund['description'] or ''
        multiple = leverage.get(fund['leverage'])
        if not multiple or 'etf' not in (fund['typespecs'] or []) or re.search(r'\bETNs?\b', description, re.I):
            continue
        if not fund['time'] or datetime.fromtimestamp(fund['time'], NY_TZ).date() < day:
            continue
        if re.search(r'\b(inverse|short)\b|UltraShort', description, re.I):
            multiple = -abs(multiple)
        benchmark = fund['index_tracked']
        stock = known.get(symbol) or BENCHMARKS.get(benchmark)
        if not stock:
            stock = next((name for token, name in ALIASES.items()
                          if re.search(r'\b'+re.escape(token)+r'\b', description, re.I)), None)
        if not stock and benchmark and benchmark != 'No Underlying Index' and 'Index' in benchmark:
            stock = benchmark
        if not stock:
            match = re.search(r'\b(?:Long|Short|Inverse|UltraShort|Ultra) ([A-Z]{1,5})\b|\b([A-Z]{1,5}) (?:Bull|Bear|[23][Xx])\b', description)
            if match and (match[1] or match[2]) not in {'FTSE', 'S', 'MSCI', 'ETF', 'NYSE', 'VIX'}:
                stock = match[1] or match[2]
        if not stock and benchmark and benchmark != 'No Underlying Index':
            stock = benchmark
        if not stock:
            continue
        sides = groups.setdefault((stock, abs(multiple)), {'long': [], 'short': []})
        sides['long' if multiple > 0 else 'short'].append(symbol)
    if not all((stock, size) in groups for stock, size in [('QQQ', 3), ('SPY', 2)]):
        raise RuntimeError('Missing current US ETF data')
    return {key: sides for key, sides in groups.items() if sides['long'] and sides['short']}


def price_symbol(stock):
    return PRICE_SYMBOLS.get(stock, stock if re.fullmatch('[A-Z]{1,5}', stock) else None)


def build(mapping, history, day):
    volumes = {}
    sessions = history['TQQQ'].Close.dropna().sort_index().index[-10:]
    if len(sessions) != 10 or sessions[-1].date() != day:
        raise RuntimeError('Incomplete trading calendar')
    for symbol, frame in history.items():
        bars = frame[['Close', 'Volume']].dropna().sort_index()
        recent = bars.reindex(sessions)
        if recent.isna().any().any() or (recent.Close <= 0).any() or recent.Volume.iloc[-1] <= 0:
            continue
        shares = float(recent.Volume.mean())
        dollars = float((recent.Close * recent.Volume).mean())
        if shares >= MIN_DAILY_SHARES or dollars >= MIN_DAILY_DOLLARS:
            volumes[symbol] = (shares, bars, dollars)
    result = {}
    for (stock, multiple), sides in mapping.items():
        selected = [max((s for s in sides[side] if s in volumes),
                        key=lambda s: (volumes[s][2], s), default=None)
                    for side in ('long', 'short')]
        if None in selected:
            continue
        long, short = selected
        turnover = sum(volumes[s][2] for s in selected)
        if stock in result and result[stock][0] >= turnover:
            continue
        bars = pd.concat([(volumes[s][1].Close * volumes[s][1].Volume).rename(side)
                          for s, side in zip(selected, ('long', 'short'))], axis=1).dropna().tail(65)
        if len(bars) < 10 or bars.index[-1].date() != day:
            continue
        rows = [{'date': index.date().isoformat(), 'long': round(row.long), 'short': round(row.short)}
                for index, row in bars.iterrows()]
        underlying = history.get(price_symbol(stock))
        if underlying is not None:
            prices = underlying[['Open', 'High', 'Low', 'Close']].dropna()
            by_date = {index.date().isoformat(): [round(float(value), 4) for value in row]
                       for index, row in prices.iterrows() if (row > 0).all()}
            for row in rows:
                if row['date'] in by_date:
                    row['price'] = by_date[row['date']]
        shares_only = [s for s in selected if volumes[s][2] < MIN_DAILY_DOLLARS]
        result[stock] = (turnover, {'leverage': multiple, 'sharesOnly': shares_only, 'longDollars': round(volumes[long][2]),
                       'shortDollars': round(volumes[short][2]), 'stock': stock, 'long': long, 'short': short,
                       'longShares': round(volumes[long][0]), 'shortShares': round(volumes[short][0]), 'history': rows})
    return [result[key][1] for key in sorted(result)]

def main():
    mapping = json.loads((ROOT/'data/etf_positioning_pairs.json').read_text())
    day = latest_close(datetime.now(NY_TZ))
    mapping = discover(mapping, day)
    funds = {s for sides in mapping.values() for names in sides.values() for s in names}
    symbols = sorted(funds | {price_symbol(stock) for stock, _ in mapping if price_symbol(stock)})
    history = {}
    for offset in range(0, len(symbols), 60):
        batch = symbols[offset:offset+60]
        data = yf.download(batch, start=day-timedelta(days=120), end=day+timedelta(days=1),
                           auto_adjust=False, group_by='ticker', threads=8, progress=False, timeout=20)
        for symbol in batch:
            if symbol in data.columns.get_level_values(0):
                history[symbol] = data[symbol]
    missing = [s for s in funds if s not in history or history[s].Close.dropna().empty
               or history[s].Close.dropna().index[-1].date() != day]
    if missing:
        raise RuntimeError(f'Missing current ETF bars: {missing}')
    pairs = build(mapping, history, day)
    if not pairs:
        raise RuntimeError('Empty ETF scan. Check upstream coverage.')
    output = ROOT/'outputs/etf_positioning.json'
    payload = {'date': day.isoformat(), 'generatedAt': datetime.now(NY_TZ).isoformat(), 'pairs': pairs,
               'candidateCount': len(mapping)}
    previous = json.loads(output.read_text()) if output.exists() else {}
    if previous.get('date') == payload['date'] and previous.get('pairs') == pairs:
        print(f'{day}: ETF positioning already current')
        return
    temporary = output.with_suffix('.tmp')
    temporary.write_text(json.dumps(payload, separators=(',', ':'), allow_nan=False)+'\n')
    temporary.replace(output)
    print(f'{day}: {len(pairs)} qualifying pairs from {len(mapping)} underlyings')

if __name__ == '__main__':
    main()
