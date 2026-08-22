import asyncio
import json
from websocket_client import WebSocketClient
from logger import Logger
async def main():
    # 加载配置
    with open('config.json', "r", encoding='utf-8') as f:
            config = json.load(f)

    endpoints = config.get('protocol_endpoints')
    if not endpoints:
        # Migrate the old embedded OneBot client setting in memory.
        endpoints = [{
            'id': 'onebot-1', 'protocol': 'onebot_v11',
            'host': config.get('websocket_host', '127.0.0.1'),
            'port': config.get('websocket_port', 3001),
            'path': '/', 'enabled': True,
            'target_groups': config.get('target_groups', [])
        }]
    
    # 创建WebSocket客户端
    client = WebSocketClient(endpoints)
    
    # 连接并运行
    Logger().debug("Autowater已启动，正在连接WebSocket...")
    try:
        await client.connect()
    except KeyboardInterrupt:
        Logger().error("程序已停止")

if __name__ == "__main__":
    asyncio.run(main())
