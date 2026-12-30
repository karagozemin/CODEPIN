CREATE TABLE plans (
  network TEXT NOT NULL,
  tx TEXT NOT NULL,
  invoice TEXT NOT NULL,
  terms TEXT NOT NULL,
  PRIMARY KEY (network, tx),
  UNIQUE (network, invoice),
  UNIQUE (network, tx, invoice, terms)
);
CREATE TABLE credits (
  network TEXT NOT NULL,
  tx TEXT NOT NULL,
  invoice TEXT NOT NULL,
  terms TEXT NOT NULL,
  PRIMARY KEY (network, tx),
  UNIQUE (network, invoice),
  FOREIGN KEY (network, tx, invoice, terms)
    REFERENCES plans (network, tx, invoice, terms)
);
