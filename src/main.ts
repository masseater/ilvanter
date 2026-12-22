import "@fontsource/zen-old-mincho/400.css";
import "@fontsource/zen-old-mincho/700.css";
import "@fontsource/biz-udpgothic/400.css";
import "@fontsource/biz-udpgothic/700.css";
import "./style.css";
import "./core/flow.ts";
import { App, screens } from "./ui/app.ts";
import { battleScreen } from "./ui/screens/battle.ts";
import { demoEndScreen, deployScreen, gameOverScreen, resultScreen, routeScreen } from "./ui/screens/flow.ts";
import { hubScreen } from "./ui/screens/hub.ts";
import { menuScreen } from "./ui/screens/menu.ts";
import { sceneScreen } from "./ui/screens/scene.ts";
import { titleScreen } from "./ui/screens/title.ts";
import { installDebug } from "./ui/debug.ts";

Object.assign(screens, {
  title: titleScreen,
  scene: sceneScreen,
  hub: hubScreen,
  route: routeScreen,
  deploy: deployScreen,
  battle: battleScreen,
  result: resultScreen,
  demoEnd: demoEndScreen,
  gameOver: gameOverScreen,
  menu: menuScreen,
});

const app = new App();
installDebug(app);
void document.fonts.ready.then(() => {
  if (!app.screen) app.toTitle();
});
window.setTimeout(() => {
  if (!app.screen) app.toTitle();
}, 1500);
