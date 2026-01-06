const express = require("express");
const app = express();

app.use(express.json());
app.use(require("./routes/lowStockAlerts"));

module.exports = app;
