"""COT publication calendar, separate from position observations."""
from datetime import date,timedelta
# CFTC 2026 release schedule. https://www.cftc.gov/MarketReports/CommitmentsofTraders/ReleaseSchedule/index.htm
DELAYED_2026={'2025-12-30':'2026-01-05','2026-06-16':'2026-06-22','2026-06-30':'2026-07-06','2026-11-10':'2026-11-16','2026-11-24':'2026-11-30'}
SEMIWEEKLY_START = date(2026, 12, 14)

def is_scheduled_observation(day):
    if day < SEMIWEEKLY_START:
        return day.weekday() == 1
    # The published December 2026 calendar has no release for December 23 positions.
    return day.weekday() in (0, 2) and day != date(2026, 12, 23)

def publication_date(observation):
    if observation in DELAYED_2026:return DELAYED_2026[observation], 'CFTC 2026 release schedule'
    day=date.fromisoformat(observation)
    if day >= SEMIWEEKLY_START:
        release = day + timedelta(days=2)
        holiday_delays = {
            '2026-12-30': '2027-01-04',
            '2027-06-16': '2027-06-21',
            '2027-11-10': '2027-11-15',
            '2027-11-24': '2027-11-29',
            '2027-12-22': '2027-12-27',
        }
        if observation in holiday_delays:
            return holiday_delays[observation], 'CFTC release schedule'
        return release.isoformat(), 'Estimated regular CFTC release, two days after observation'
    release=day+timedelta(days=(4-day.weekday())%7)
    # Older datasets contain observation dates, not publication timestamps.
    return release.isoformat(),('CFTC 2026 release schedule' if release.year==2026 else 'Estimated regular Friday release; historical publication timestamp unavailable')
def stamp_market(market):
    for row in market['history']:
        row['release_date'],row['release_date_source']=publication_date(row['date'])
    return market
