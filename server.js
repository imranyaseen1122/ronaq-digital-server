// Ronaq Digital - server entry point.
const app = require('./app');

const PORT = process.env.PORT || 3000;

async function main() {
  // Create the first admin from ADMIN_EMAIL / ADMIN_PASSWORD if those are set
  // and no admin exists yet. No credential is ever logged or stored in a file.
  // Both stores share one database, so this is the same admin as Ronaq Deals.
  if (typeof app.ensureAdminFromEnv === 'function') {
    await app.ensureAdminFromEnv();
  }
  app.listen(PORT, () => {
    console.log('Ronaq Digital running on port ' + PORT);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
