import { expect, test } from "vitest";
import { Hub } from "../server/data/hub.ts";

test("a connection that is cleaned up twice does not take a newer one with it", () => {
  const hub = new Hub<string>();
  const heard: string[] = [];
  const stopOld = hub.subscribe("tondo", (message) => heard.push(`old ${message}`));
  stopOld();
  // The tablet was reloaded: it is connected again before the old connection has fully ended.
  hub.subscribe("tondo", (message) => heard.push(`new ${message}`));
  stopOld();
  hub.tell("tondo", "order 7");
  expect(heard).toEqual(["new order 7"]);
});
