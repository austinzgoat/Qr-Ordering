/** Passes on what just changed to everyone with that topic open. Works because all of them are connected to this one server. */
export class Hub<Message> {
  private readonly listeners = new Map<string, Set<(message: Message) => void>>();

  subscribe(topic: string, listener: (message: Message) => void) {
    const set = this.listeners.get(topic) ?? new Set();
    this.listeners.set(topic, set.add(listener));
    return () => {
      set.delete(listener);
      // By now the topic can have a new set, for someone who connected after everyone had left.
      if (!set.size && this.listeners.get(topic) === set) this.listeners.delete(topic);
    };
  }

  tell(topic: string, message: Message) {
    for (const listener of [...(this.listeners.get(topic) ?? [])]) listener(message);
  }
}
