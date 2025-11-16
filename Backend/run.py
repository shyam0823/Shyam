from app import create_app
import os
app = create_app()



@app.route("/test", methods=["GET"])
def test():
    return {"status": "working"}, 200


if __name__ == "__main__":
    app.run(host ="0.0.0.0",port=int(os.environ.get("PORT",5000)))
