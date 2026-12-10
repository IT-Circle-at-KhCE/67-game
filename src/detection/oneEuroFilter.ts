function smoothingFactor(dtSeconds: number, cutoffHz: number): number {
  const tau = 1 / (2 * Math.PI * cutoffHz);
  return 1 / (1 + tau / dtSeconds);
}

export class OneEuroFilter {
  private previousValue: number | null = null;
  private previousDerivative = 0;
  private previousTime = 0;

  constructor(
    public minCutoff: number,
    public beta: number,
    public derivativeCutoff = 1,
  ) {}

  reset(): void {
    this.previousValue = null;
    this.previousDerivative = 0;
  }

  filter(value: number, timeMs: number): number {
    if (this.minCutoff <= 0 || this.previousValue === null) {
      this.previousValue = value;
      this.previousTime = timeMs;
      this.previousDerivative = 0;
      return value;
    }
    const dt = Math.max((timeMs - this.previousTime) / 1000, 1e-3);
    this.previousTime = timeMs;
    const derivative = (value - this.previousValue) / dt;
    const derivativeAlpha = smoothingFactor(dt, this.derivativeCutoff);
    const smoothedDerivative = derivativeAlpha * derivative + (1 - derivativeAlpha) * this.previousDerivative;
    const cutoff = this.minCutoff + this.beta * Math.abs(smoothedDerivative);
    const alpha = smoothingFactor(dt, cutoff);
    const smoothedValue = alpha * value + (1 - alpha) * this.previousValue;
    this.previousValue = smoothedValue;
    this.previousDerivative = smoothedDerivative;
    return smoothedValue;
  }
}
