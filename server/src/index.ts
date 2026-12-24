import { app } from './app.js';
import { environment } from './config.js';

app.listen(environment.PORT, () => {
  console.log(`Krikbuzz Live server listening on port ${environment.PORT}`);
});
