"""Database schema analysis (ASM-F-064): fixtures for true positives and known false-positive traps."""

from acf.domains.review.analyzers import schema
from acf.domains.review.analyzers.base import load_zip
from tests.test_review_analyzers import make_zip


def rules(files: dict[str, str]) -> dict[str, list[str]]:
    return {f.rule_id: [str(e["snippet"]) for e in f.evidence] for f in schema.scan(load_zip(make_zip(files)))}


DDL = """
CREATE TABLE customers (id bigserial PRIMARY KEY, email text UNIQUE);
CREATE TABLE orders (
    id bigserial PRIMARY KEY,
    customer_id bigint NOT NULL REFERENCES customers(id),   -- no index: flagged
    note text
);
CREATE TABLE order_items (
    order_id bigint REFERENCES orders(id),
    product_id bigint,
    qty int CHECK (qty > 0),
    PRIMARY KEY (order_id, product_id)                      -- leading PK column covers order_id
);
CREATE TABLE audit_log (at timestamptz, message text);
/* CREATE TABLE commented_out (x int REFERENCES customers(id)); */
"""


def test_fk_without_index_and_missing_primary_key() -> None:
    out = rules({"db/schema.sql": DDL})
    assert out["db.fk-no-index"] == ["orders(customer_id) -> customers"]
    assert out["db.no-primary-key"] == ["table audit_log"]
    assert "db.wide-table" not in out


def test_index_in_a_later_migration_covers_the_key_and_drop_index_uncovers_it() -> None:
    later = {
        "migrations/0001_init.sql": DDL,
        "migrations/0002_idx.sql": "CREATE INDEX ix_orders_customer ON orders (customer_id, id);",
    }
    assert "db.fk-no-index" not in rules(later)
    dropped = dict(later, **{"migrations/0003_drop.sql": "DROP INDEX IF EXISTS ix_orders_customer;"})
    assert rules(dropped)["db.fk-no-index"] == ["orders(customer_id) -> customers"]


def test_alter_table_foreign_keys_and_python_migrations() -> None:
    migration = '''
def upgrade():
    op.execute("""CREATE TABLE teams (id uuid PRIMARY KEY, org_id uuid NOT NULL)""")
    op.execute("ALTER TABLE teams ADD CONSTRAINT fk_org FOREIGN KEY (org_id) REFERENCES orgs (id)")
    op.execute("CREATE TABLE orgs (id uuid PRIMARY KEY)")
    op.execute("CREATE INDEX ix_teams_org ON teams "
               "(org_id)")
'''
    assert rules({"migrations/versions/0001.py": migration}) == {}
    unindexed = migration.replace('op.execute("CREATE INDEX ix_teams_org ON teams "\n               "(org_id)")', "")
    assert rules({"migrations/versions/0001.py": unindexed})["db.fk-no-index"] == ["teams(org_id) -> orgs"]
    alembic = unindexed + '    op.create_index(op.f("ix_teams_org"), "teams", ["org_id"])\n'
    assert rules({"migrations/versions/0001.py": alembic}) == {}


def test_mysql_files_skip_the_index_rule_and_tests_are_ignored() -> None:
    mysql = "CREATE TABLE a (id int PRIMARY KEY, b_id int, FOREIGN KEY (b_id) REFERENCES b(id)) ENGINE=InnoDB;"
    assert "db.fk-no-index" not in rules({"schema.sql": mysql})
    assert rules({"tests/fixtures/schema.sql": DDL}) == {}


def test_sqlalchemy_models_and_wide_tables() -> None:
    models = """
class Order(Base):
    __tablename__ = "orders"
    id: Mapped[int] = mapped_column(primary_key=True)
    customer_id: Mapped[int] = mapped_column(ForeignKey("customers.id"))
    shop_id: Mapped[int] = mapped_column(ForeignKey("shops.id"), index=True)


class Mixed(IdMixin, Base):
    __tablename__ = "mixed"
    __table_args__ = (Index("ix_mixed_owner", "owner_id"),)
    owner_id = Column(ForeignKey("users.id"))
"""
    out = rules({"app/models.py": models})
    assert out["db.fk-no-index"] == ["orders(customer_id) -> customers"]
    assert "db.no-primary-key" not in out  # ORM keys may come from mixins this scan cannot see
    cols = ",\n".join(f"c{i} int" for i in range(60))
    wide = rules({"s.sql": f"CREATE TABLE big (id int PRIMARY KEY,\n{cols});"})
    assert wide["db.wide-table"] == ["table big: 61 columns"]
