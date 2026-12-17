CREATE TABLE multi_drive_turn_rate (
  room TEXT NOT NULL,
  seat INTEGER NOT NULL,
  window_at INTEGER NOT NULL,
  requests INTEGER NOT NULL,
  PRIMARY KEY (room, seat),
  FOREIGN KEY (room, seat) REFERENCES multi_drive_member(room, seat) ON DELETE CASCADE
);
