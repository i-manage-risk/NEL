"""Refresh the selected 2x long/inverse ETF pairs from completed daily bars."""
from datetime import datetime, timedelta
from pathlib import Path
import json
import sys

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

def build(mapping, history, day):
    volumes = {}
    for symbol, frame in history.items():
        bars = frame[['Close', 'Volume']].dropna().sort_index()
        bars = bars.loc[(bars.Close > 0) & (bars.Volume > 0)]
        bars = bars.loc[bars.index.date <= day]
        if len(bars) >= 10 and bars.index[-1].date() == day:
            volumes[symbol] = (float(bars.Volume.tail(10).mean()), bars)
    result = []
    for stock, sides in mapping.items():
        selected = [max((s for s in sides[side] if s in volumes), key=lambda s: volumes[s][0], default=None)
                    for side in ('long', 'short')]
        if None in selected or min(volumes[s][0] for s in selected) < 500_000:
            continue
        long, short = selected
        bars = pd.concat([(volumes[s][1].Close * volumes[s][1].Volume).rename(side)
                          for s, side in zip(selected, ('long', 'short'))], axis=1).dropna().tail(65)
        if len(bars) < 10 or bars.index[-1].date() != day:
            continue
        rows = [{'date': index.date().isoformat(), 'long': round(row.long), 'short': round(row.short)}
                for index, row in bars.iterrows()]
        underlying = history.get('000660.KS' if stock == 'SK Hynix' else stock)
        if underlying is not None:
            prices = underlying[['Open', 'High', 'Low', 'Close']].dropna()
            by_date = {index.date().isoformat(): [round(float(value), 4) for value in row]
                       for index, row in prices.iterrows() if (row > 0).all()}
            for row in rows:
                if row['date'] in by_date:
                    row['price'] = by_date[row['date']]
        result.append({'stock': stock, 'long': long, 'short': short,
                       'longShares': round(volumes[long][0]), 'shortShares': round(volumes[short][0]), 'history': rows})
    return result

def main():
    mapping = json.loads((ROOT/'data/etf_positioning_pairs.json').read_text())
    day = latest_close(datetime.now(NY_TZ))
    symbols = sorted({s for sides in mapping.values() for names in sides.values() for s in names}
                     | {'000660.KS' if stock == 'SK Hynix' else stock for stock in mapping})
    history = {}
    for offset in range(0, len(symbols), 60):
        batch = symbols[offset:offset+60]
        data = yf.download(batch, start=day-timedelta(days=120), end=day+timedelta(days=1),
                           auto_adjust=False, group_by='ticker', threads=8, progress=False, timeout=20)
        for symbol in batch:
            if symbol in data.columns.get_level_values(0):
                history[symbol] = data[symbol]
    pairs = build(mapping, history, day)
    if not pairs:
        raise RuntimeError('No current liquid ETF pairs; retaining previous snapshot')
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
