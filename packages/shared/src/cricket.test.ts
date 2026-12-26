import { describe, expect, it } from 'vitest';
import {
  buildScoreboard,
  computeRunRate,
  formatOvers,
  getBallPosition,
  getOverNumber,
  getPredictionBucket,
  isLegalDelivery,
  scorePrediction,
} from './cricket.js';

describe('cricket math helpers', () => {
  it('identifies legal vs illegal deliveries', () => {
    expect(isLegalDelivery(null)).toBe(true);
    expect(isLegalDelivery('bye')).toBe(true);
    expect(isLegalDelivery('leg_bye')).toBe(true);
    expect(isLegalDelivery('wide')).toBe(false);
    expect(isLegalDelivery('no_ball')).toBe(false);
  });

  it('formats overs from legal balls only', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(1)).toBe('0.1');
    expect(formatOvers(5)).toBe('0.5');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(14)).toBe('2.2');
    expect(formatOvers(30)).toBe('5.0');
  });

  it('computes run rate using fractional overs (not display string)', () => {
    expect(computeRunRate(0, 0)).toBe(0);
    expect(computeRunRate(12, 6)).toBe(12);
    // 14 legal balls = 2.3333 overs, NOT 2.2! 28 / (14/6) = 12.00
    expect(computeRunRate(28, 14)).toBe(12);
    // 10 runs off 13 balls = 4.62 RPO
    expect(computeRunRate(10, 13)).toBe(4.62);
  });

  it('tracks 1-indexed over numbers and ball labels across boundaries and extras', () => {
    expect(getOverNumber(0)).toBe(1);
    expect(getOverNumber(5)).toBe(1);
    expect(getOverNumber(6)).toBe(2);

    expect(getBallPosition(0, false)).toEqual({ overNumber: 1, ballInOver: 0, overLabel: '0.0' });
    expect(getBallPosition(0, true)).toEqual({ overNumber: 1, ballInOver: 1, overLabel: '0.1' });
    expect(getBallPosition(5, true)).toEqual({ overNumber: 1, ballInOver: 6, overLabel: '0.6' });
    expect(getBallPosition(6, false)).toEqual({ overNumber: 2, ballInOver: 0, overLabel: '1.0' });
    expect(getBallPosition(6, true)).toEqual({ overNumber: 2, ballInOver: 1, overLabel: '1.1' });
  });

  it('builds consistent scoreboard snapshots', () => {
    expect(buildScoreboard(38, 1, 16)).toEqual({
      runs: 38,
      wickets: 1,
      legalBalls: 16,
      overs: '2.4',
      runRate: 14.25,
    });
  });

  it('maps runs to prediction buckets on exact boundaries', () => {
    expect(getPredictionBucket(0)).toBe('0-5');
    expect(getPredictionBucket(5)).toBe('0-5');
    expect(getPredictionBucket(6)).toBe('6-10');
    expect(getPredictionBucket(10)).toBe('6-10');
    expect(getPredictionBucket(11)).toBe('11+');
    expect(getPredictionBucket(24)).toBe('11+');
  });

  it('scores all 9 prediction bucket pairs accurately', () => {
    // Exact matches (+10)
    expect(scorePrediction('0-5', '0-5')).toBe(10);
    expect(scorePrediction('6-10', '6-10')).toBe(10);
    expect(scorePrediction('11+', '11+')).toBe(10);
    // Adjacent matches (+3)
    expect(scorePrediction('0-5', '6-10')).toBe(3);
    expect(scorePrediction('6-10', '0-5')).toBe(3);
    expect(scorePrediction('6-10', '11+')).toBe(3);
    expect(scorePrediction('11+', '6-10')).toBe(3);
    // Non-adjacent (0)
    expect(scorePrediction('0-5', '11+')).toBe(0);
    expect(scorePrediction('11+', '0-5')).toBe(0);
  });
});
