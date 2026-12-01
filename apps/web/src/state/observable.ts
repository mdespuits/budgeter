/** Observer: tells its listeners when its state is replaced. */
export abstract class Observable<S> {
  private readonly listeners = new Set<() => void>();

  protected constructor(private state: S) {}

  // Arrow functions, so React can call them without the instance.
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly snapshot = (): S => this.state;

  protected publish(change: Partial<S>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }
}
