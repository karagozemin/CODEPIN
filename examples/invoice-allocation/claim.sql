INSERT INTO credits (network, tx, invoice, terms)
SELECT network, tx, invoice, terms FROM plans
WHERE network = $1 AND tx = $2 AND invoice = $3 AND terms = $4
ON CONFLICT DO NOTHING
RETURNING tx
