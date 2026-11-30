export type UpdatePriority = "urgent" | "transition";

type ScheduledTask = () => void;

export class UpdateScheduler {
  #urgentTasks = new Set<ScheduledTask>();
  #transitionTasks = new Set<ScheduledTask>();
  #flushScheduled = false;

  schedule(task: ScheduledTask, priority: UpdatePriority = "urgent"): void {
    if (priority === "urgent") {
      this.#transitionTasks.delete(task);
      this.#urgentTasks.add(task);
    } else if (!this.#urgentTasks.has(task)) {
      this.#transitionTasks.add(task);
    }

    this.#scheduleFlush();
  }

  #scheduleFlush(): void {
    if (this.#flushScheduled) return;

    this.#flushScheduled = true;
    queueMicrotask(() => this.#flush());
  }

  #flush(): void {
    try {
      while (this.#urgentTasks.size > 0 || this.#transitionTasks.size > 0) {
        const queue =
          this.#urgentTasks.size > 0
            ? this.#urgentTasks
            : this.#transitionTasks;
        const task = queue.values().next().value;

        if (task === undefined) break;

        queue.delete(task);
        task();
      }
    } finally {
      this.#flushScheduled = false;

      if (this.#urgentTasks.size > 0 || this.#transitionTasks.size > 0) {
        this.#scheduleFlush();
      }
    }
  }

  cancel(task: ScheduledTask): void {
    this.#urgentTasks.delete(task);
    this.#transitionTasks.delete(task);
  }
}

export const updateScheduler = new UpdateScheduler();
