import code from 'worker-code';
import type { Question, Reply } from '../messages.ts';

/**
 * Manages the worker. It answers one question at a time; a new question or `stop` ends the computation in
 * progress. The solver can't be interrupted, so ending it means closing the worker and starting a new one.
 */
export class Solver {
  private readonly url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  private id = 0;
  /** The worker reported an error; the next question goes to a new one. */
  private broken = false;
  private listener: ((reply: Reply) => void) | null = null;
  private worker = this.start();

  private start(): Worker {
    this.broken = false;
    const worker = new Worker(this.url);
    worker.onmessage = (e: MessageEvent<Reply>) => this.receive(e.data);
    worker.onerror = (e) => this.receive({ id: this.id, kind: 'error', message: e.message || 'worker' });
    return worker;
  }

  private receive(reply: Reply): void {
    const { listener } = this;
    if (reply.id !== this.id) return;
    if (reply.kind === 'error') this.broken = true;
    if (reply.kind !== 'progress') this.listener = null;
    listener?.(reply);
  }

  ask(question: Omit<Question, 'id'>, listener: (reply: Reply) => void): void {
    this.stop();
    if (this.broken) this.restart();
    this.listener = listener;
    this.worker.postMessage({ ...question, id: ++this.id } satisfies Question);
  }

  stop(): void {
    if (!this.listener) return;
    this.listener = null;
    this.restart();
  }

  private restart(): void {
    this.worker.terminate();
    this.worker = this.start();
  }
}
