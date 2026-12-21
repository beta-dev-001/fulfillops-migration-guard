-- Preserve existing rows and foreign keys while widening the status check.
ALTER TABLE shipments RENAME TO shipments_legacy;
CREATE TABLE shipments (
  id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, order_id TEXT NOT NULL UNIQUE,
  carrier TEXT NOT NULL, tracking_ref TEXT,
  status TEXT NOT NULL CHECK(status IN ('QUEUED','PACKED','DISPATCHED','DELIVERED','CANCELLED')),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  FOREIGN KEY(tenant_id,order_id) REFERENCES orders(tenant_id,id)
);
INSERT INTO shipments SELECT * FROM shipments_legacy;
DROP TABLE shipments_legacy;
CREATE INDEX shipments_tenant_status ON shipments(tenant_id,status,created_at);
