import redshift_connector


def push(rows):
    conn = redshift_connector.connect(host="analytics.example.internal", database="dev")
    cur = conn.cursor()
    for row in rows:
        cur.execute("INSERT INTO analytics.events (id, kind) VALUES (%s, %s)", row)
    conn.commit()
