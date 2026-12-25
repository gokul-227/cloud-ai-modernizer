from kafka import KafkaConsumer, KafkaProducer

consumer = KafkaConsumer("orders", group_id="billing", enable_auto_commit=True)
producer = KafkaProducer(bootstrap_servers="broker:9092")
for message in consumer:
    producer.send("invoices", message.value)
