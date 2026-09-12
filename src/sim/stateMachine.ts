/**
 * Tracking state machine.
 *
 *   IDLE ──run──▶ SCANNING ──N good detections──▶ ACQUIRING
 *                    ▲                                │ error < lockEnter for lockDwell
 *                    │                                ▼
 *                    │                            TRACKING
 *                    │                             │    ▲
 *                    │            detection lost   │    │ detection back
 *                    │                             ▼    │
 *                    └──── coast > maxCoast ──── DEGRADED
 *
 * Every transition is gated by a dwell counter, and the lock thresholds have
 * hysteresis (lockEnter < lockExit), so the badge does not chatter when the
 * error sits near a boundary. Transitions are timestamped so the metrics
 * module can measure time-to-first-lock and reacquisition time.
 */

import { TRACK } from './config';
import { TrackState } from './types';

export interface Transition {
  from: TrackState;
  to: TrackState;
  t: number;
}

export class TrackStateMachine {
  state: TrackState = 'IDLE';
  private dwell = 0;
  lastTransition: Transition | null = null;
  readonly history: Transition[] = [];

  /** Wall-clock sim time at which the current state was entered. */
  enteredAt = 0;

  reset() {
    this.state = 'IDLE';
    this.dwell = 0;
    this.enteredAt = 0;
    this.lastTransition = null;
    this.history.length = 0;
  }

  private go(to: TrackState, t: number) {
    if (to === this.state) return;
    const tr = { from: this.state, to, t };
    this.lastTransition = tr;
    this.history.push(tr);
    if (this.history.length > 64) this.history.shift();
    this.state = to;
    this.dwell = 0;
    this.enteredAt = t;
  }

  /**
   * @param t             sim time, s
   * @param running       engine is running
   * @param detected      a candidate passed the detector this frame
   * @param snrDb         its SNR (only meaningful when detected)
   * @param accepted      the estimator accepted the measurement (passed the NIS gate)
   * @param totalErr      current cross-boresight error magnitude, deg
   * @param coastTime     seconds since the last accepted measurement
   * @param estimatorReady the filter has been initialised
   */
  update(
    t: number,
    running: boolean,
    detected: boolean,
    snrDb: number,
    accepted: boolean,
    totalErr: number,
    coastTime: number,
    estimatorReady: boolean,
  ): TrackState {
    if (!running) {
      this.go('IDLE', t);
      return this.state;
    }
    if (this.state === 'IDLE') {
      this.go('SCANNING', t);
      return this.state;
    }

    // Acquisition demands a strong, unambiguous detection because no gate is
    // available while scanning. Once a track exists, the gate and the
    // innovation test do the discriminating, so a much weaker detection is
    // acceptable — this is what lets the loop ride out turbulence fades.
    const needSnr =
      this.state === 'SCANNING' ? TRACK.minAcquireSnrDb : TRACK.minTrackSnrDb;
    const good = detected && accepted && snrDb >= needSnr;

    switch (this.state) {
      case 'SCANNING': {
        this.dwell = good ? this.dwell + 1 : 0;
        if (this.dwell >= TRACK.acquireDwell && estimatorReady) {
          this.go('ACQUIRING', t);
        }
        break;
      }

      case 'ACQUIRING': {
        if (!good) {
          this.dwell = 0;
          if (coastTime > TRACK.maxCoast) this.go('SCANNING', t);
          else if (detected === false && estimatorReady && coastTime > 0.12)
            this.go('DEGRADED', t);
          break;
        }
        this.dwell = totalErr < TRACK.lockEnter ? this.dwell + 1 : 0;
        if (this.dwell >= TRACK.lockDwell) this.go('TRACKING', t);
        break;
      }

      case 'TRACKING': {
        if (!good) {
          this.go('DEGRADED', t);
          break;
        }
        // Hysteresis: leaving lock requires exceeding the larger threshold and
        // staying there.
        this.dwell = totalErr > TRACK.lockExit ? this.dwell + 1 : 0;
        if (this.dwell >= TRACK.unlockDwell) this.go('ACQUIRING', t);
        break;
      }

      case 'DEGRADED': {
        if (good) {
          this.dwell++;
          if (this.dwell >= TRACK.reacquireDwell) {
            this.go(totalErr < TRACK.lockExit ? 'TRACKING' : 'ACQUIRING', t);
          }
        } else {
          this.dwell = 0;
          if (coastTime > TRACK.maxCoast) this.go('SCANNING', t);
        }
        break;
      }
    }

    return this.state;
  }

  /** True when the controller should be driven from the estimate. */
  get closedLoop() {
    return (
      this.state === 'ACQUIRING' ||
      this.state === 'TRACKING' ||
      this.state === 'DEGRADED'
    );
  }

  get locked() {
    return this.state === 'TRACKING';
  }
}

export const STATE_META: Record<
  TrackState,
  { color: string; label: string; blurb: string }
> = {
  IDLE: {
    color: '#8b93a7',
    label: 'IDLE',
    blurb: 'Loop stopped. Gimbal holding.',
  },
  SCANNING: {
    color: '#00d4ff',
    label: 'SCANNING',
    blurb: 'Open-loop spiral search. No gate applied to the detector.',
  },
  ACQUIRING: {
    color: '#ffd700',
    label: 'ACQUIRING',
    blurb: 'Track initialised. Closing on the beacon; not yet within lock threshold.',
  },
  TRACKING: {
    color: '#00ff88',
    label: 'TRACKING',
    blurb: 'Closed-loop lock. Error inside the lock threshold.',
  },
  DEGRADED: {
    color: '#ff6b35',
    label: 'DEGRADED',
    blurb: 'No valid detection. Coasting on the Kalman prediction.',
  },
};
