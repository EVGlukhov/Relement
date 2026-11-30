export type UpdatePriority = "urgent" | "transition";

type ScheduledTask = () => void;

export class UpdateScheduler {
  #urgentTasks = new Set<ScheduledTask>();
  #transitionTasks = new Set<ScheduledTask>();
  #flushScheduled = false;
  #runningTask: ScheduledTask | undefined;
  #runningPriority: UpdatePriority | undefined;
  #yieldAfterCurrentTask = false;

  schedule(task: ScheduledTask, priority: UpdatePriority = "urgent"): void {
    if (priority === "urgent") {
      this.#transitionTasks.delete(task);
      this.#urgentTasks.add(task);
    } else if (!this.#urgentTasks.has(task)) {
      this.#transitionTasks.add(task);

      if (
        task === this.#runningTask &&
        this.#runningPriority === "transition"
      ) {
        this.#yieldAfterCurrentTask = true;
      }
    }

    this.#scheduleFlush();
  }

  #scheduleFlush(yieldToHost = false): void {
    if (this.#flushScheduled) return;

    this.#flushScheduled = true;
    const flush = (): void => this.#flush();

    if (yieldToHost) {
      setTimeout(flush, 0);
    } else {
      queueMicrotask(flush);
    }
  }

  #flush(): void {
    let yieldToHost = false;

    try {
      while (this.#urgentTasks.size > 0 || this.#transitionTasks.size > 0) {
        const priority: UpdatePriority =
          this.#urgentTasks.size > 0 ? "urgent" : "transition";
        const queue =
          priority === "urgent" ? this.#urgentTasks : this.#transitionTasks;
        const task = queue.values().next().value;

        if (task === undefined) break;

        queue.delete(task);
        this.#runningTask = task;
        this.#runningPriority = priority;
        this.#yieldAfterCurrentTask = false;

        let taskRequestedYield = false;

        try {
          task();
        } finally {
          this.#runningTask = undefined;
          this.#runningPriority = undefined;
          taskRequestedYield = this.#yieldAfterCurrentTask;
          this.#yieldAfterCurrentTask = false;
        }

        if (
          taskRequestedYield &&
          this.#urgentTasks.size === 0 &&
          this.#transitionTasks.size > 0
        ) {
          yieldToHost = true;
          break;
        }
      }
    } finally {
      this.#flushScheduled = false;

      if (this.#urgentTasks.size > 0 || this.#transitionTasks.size > 0) {
        this.#scheduleFlush(yieldToHost);
      }
    }
  }

  cancel(task: ScheduledTask): void {
    this.#urgentTasks.delete(task);
    this.#transitionTasks.delete(task);
  }
}

export const updateScheduler = new UpdateScheduler();
