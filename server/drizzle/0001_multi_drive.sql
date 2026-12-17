CREATE TABLE multi_drive (
  room TEXT PRIMARY KEY,
  setup TEXT NOT NULL,
  opened INTEGER NOT NULL,
  start_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX multi_drive_expiry ON multi_drive(start_at, opened);

CREATE TABLE multi_drive_member (
  room TEXT NOT NULL REFERENCES multi_drive(room) ON DELETE CASCADE,
  seat INTEGER NOT NULL CHECK (seat BETWEEN 0 AND 11),
  member_key TEXT NOT NULL,
  seen INTEGER NOT NULL,
  PRIMARY KEY (room, seat),
  UNIQUE (room, member_key)
);

CREATE TABLE multi_drive_signal (
  room TEXT NOT NULL REFERENCES multi_drive(room) ON DELETE CASCADE,
  from_seat INTEGER NOT NULL,
  to_seat INTEGER NOT NULL,
  id TEXT NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY (room, from_seat, to_seat)
);
