// fix110: an expert can name a service that is not in the list ("another service").
function up(db) {
  const cols = db.prepare('PRAGMA table_info(research_expert_applications)').all().map((c) => c.name);
  if (cols.length && !cols.includes('other_services')) db.exec('ALTER TABLE research_expert_applications ADD COLUMN other_services TEXT');
}
module.exports = { up };
