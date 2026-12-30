const { createApp } = require('./src/app');
const port = process.env.PORT || 3000;
createApp(process.env.DATA_FILE || 'data/db.json').listen(port, () => console.log(`http://localhost:${port}`));
