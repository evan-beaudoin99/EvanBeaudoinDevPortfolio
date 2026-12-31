import { initGauges } from "../gauges";
import { boot } from "../main";
import { initTony } from "../tony/figure";

boot(() => {
  initGauges();
  initTony();
});
