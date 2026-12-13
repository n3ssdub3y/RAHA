import { defineTool } from "eve/tools";
import { forRole } from "#lib/role.ts";
import { z } from "zod";
import { getMenu, statusOf } from "#lib/menu.ts";

export default forRole("customer", defineTool({
  description: "Live menu: prices and stock (in/low/out). Never offer an 'out' item.",
  inputSchema: z.object({}),
  execute() {
    return getMenu().map((i) => ({ id: i.id, name: i.name, price: i.price, status: statusOf(i), left: i.stock }));
  },
}));
