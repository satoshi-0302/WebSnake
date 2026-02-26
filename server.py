import json
import os
import sys
from http.server import SimpleHTTPRequestHandler, HTTPServer
from urllib.parse import urlparse

PORT = 8080
SCORES_FILE = "scores.json"

# Dummy initial data for retro vibe
DUMMY_SCORES = [
    {"name": "SNAKE", "score": 1000, "message": "I am the master of the grid."},
    {"name": "CRASH", "score": 900, "message": "SYSTEM OVERRIDE SUCCESSFUL"},
    {"name": "NEO  ", "score": 800, "message": "Follow the white rabbit..."},
    {"name": "USERX", "score": 700, "message": "Just another day in cyberspace"},
    {"name": "HAL9K", "score": 600, "message": "I'm sorry Dave, I can't do that"},
    {"name": "TRON ", "score": 500, "message": "Greetings, Programs!"},
    {"name": "GHOST", "score": 400, "message": "Ghost in the shell."},
    {"name": "BLADE", "score": 300, "message": "Tears in rain..."},
    {"name": "NULL ", "score": 200, "message": "Undefined behavior detected."},
    {"name": "N00B ", "score": 100,  "message": "How do I move?"}
]

def load_scores():
    if not os.path.exists(SCORES_FILE):
        with open(SCORES_FILE, 'w') as f:
            json.dump(DUMMY_SCORES, f, indent=4)
        return DUMMY_SCORES
    
    try:
        with open(SCORES_FILE, 'r') as f:
            return json.load(f)
    except:
        return DUMMY_SCORES

def save_scores(scores):
    # Sort descending
    scores = sorted(scores, key=lambda x: x.get('score', 0), reverse=True)
    # Keep only top 10
    scores = scores[:10]
    with open(SCORES_FILE, 'w') as f:
        json.dump(scores, f, indent=4)
    return scores

class SnakeServerHandler(SimpleHTTPRequestHandler):
    def do_GET(self):
        parsed_path = urlparse(self.path)
        
        # API Route for fetching scores
        if parsed_path.path == '/api/scores':
            scores = load_scores()
            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate')
            self.end_headers()
            self.wfile.write(json.dumps(scores).encode('utf-8'))
            return
            
        # Serve static files normally
        return super().do_GET()

    def do_POST(self):
        parsed_path = urlparse(self.path)
        
        if parsed_path.path == '/api/scores':
            content_length = int(self.headers.get('Content-Length', 0))
            if content_length == 0:
                self.send_response(400)
                self.end_headers()
                return
                
            post_data = self.rfile.read(content_length)
            try:
                data = json.loads(post_data.decode('utf-8'))
                
                name = str(data.get('name', 'ANON '))[:5].upper()
                score = int(data.get('score', 0))
                message = str(data.get('message', ''))[:30]
                
                # Load current, add new, save top 10
                current_scores = load_scores()
                current_scores.append({
                    "name": name,
                    "score": score,
                    "message": message
                })
                
                updated_scores = save_scores(current_scores)
                
                self.send_response(200)
                self.send_header('Content-type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps(updated_scores).encode('utf-8'))
                
            except Exception as e:
                print(f"Error processing POST: {e}")
                self.send_response(400)
                self.end_headers()
            return
            
        self.send_response(404)
        self.end_headers()

if __name__ == '__main__':
    # Initialize file if it doesn't exist
    load_scores()
    
    server_address = ('', PORT)
    httpd = HTTPServer(server_address, SnakeServerHandler)
    print(f"WebSnake API Server running on port {PORT}...")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server.")
        sys.exit(0)
