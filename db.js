require('dotenv').config();
const { Pool, types } = require('pg');

// Return DATE columns (OID 1082) as 'YYYY-MM-DD' strings instead of JS Dates at
// local midnight, which shift by a day when serialized to UTC JSON.
types.setTypeParser(types.builtins.DATE, (value) => value);

module.exports = new Pool ({ connectionString: process.env.DATABASE_URL });
