/* AutoWater configuration console.
 *
 * The form deliberately owns the common list-shaped settings.  A JSON editor
 * remains available as an escape hatch, but day-to-day configuration never
 * requires users to hand-write JSON.
 */
document.addEventListener('DOMContentLoaded', () => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const state = {
    config: {},
    endpoints: [],
    activeTab: 'system',
    dirty: false,
    modal: null,
  };

  const clone = value => {
    if (value === undefined) return undefined;
    return JSON.parse(JSON.stringify(value));
  };
  const escapeHtml = value => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
  const get = path => path.split('.').reduce((value, key) => value == null ? undefined : value[key], state.config);
  const set = (path, value) => {
    const parts = path.split('.');
    let target = state.config;
    parts.slice(0, -1).forEach(key => {
      if (!target[key] || typeof target[key] !== 'object') target[key] = {};
      target = target[key];
    });
    target[parts[parts.length - 1]] = value;
  };

  const scalar = (path, label, type, help, defaultValue) => ({
    path, label, type, help, defaultValue,
  });
  const listField = (path, label, help) => ({
    path, label, type: 'list', help, defaultValue: [],
  });

  const groups = [
    {
      id: 'system', label: '系统与兼容', shortLabel: '系统',
      description: 'WebSocket 监听和旧版 NapCat 兼容设置。',
      fields: [
        scalar('napcat_url', '旧版 NapCat URL', 'text', '仅用于兼容旧配置；新的协议端请在上方单独添加。', ''),
        scalar('websocket_host', '默认监听主机', 'text', '协议端未单独指定时使用的监听地址。', '127.0.0.1'),
        scalar('websocket_port', '默认监听端口', 'int', '协议端未单独指定时使用的端口。', 3001),
        scalar('sym_image', '启用图片对称处理', 'bool', '图片对称相关聊天功能的开关；图像转述请在“图像”标签配置。', false),
      ],
    },
    {
      id: 'message', label: '消息处理', shortLabel: '消息',
      description: '控制关键词、随机回复、At、复读和回文等行为。',
      fields: [
        scalar('keyword_possibility', '关键词回复概率', 'prob', '命中关键词后触发回复的概率。', 0),
        listField('keyword_reply', '关键词回复规则', '每条规则包含关键词和一个可轮换的回复列表。'),
        scalar('random_reply_possibility', '随机回复概率', 'prob', '收到普通消息时从随机回复池中回复的概率。', 0),
        listField('random_reply', '随机回复内容池', '添加多条文本，触发时会随机选择一条。'),
        scalar('set_reply_possibility', '特定用户回复概率', 'prob', '命中特定用户规则后触发回复的概率。', 0),
        listField('set_reply', '特定用户回复规则', '每条规则包含 QQ 号和回复内容。'),
        scalar('emoji_possibility', '特定用户表情概率', 'prob', '命中特定用户表情规则后执行贴表情的概率。', 0),
        listField('set_emoji', '特定用户表情规则', '每条规则包含 QQ 号和要发送的表情 ID。'),
        scalar('do_emoji_threshold_reply', '启用表情阈值回复', 'bool', '达到指定表情数量时触发回复。', false),
        scalar('emoji_threshold_reply_possibility', '表情阈值回复概率', 'prob', '达到阈值后触发回复的概率。', 0),
        listField('emoji_threshold_reply', '表情阈值规则', '每条规则包含表情 ID、数量阈值和回复列表。'),
        scalar('do_follow_emoji', '启用跟贴表情', 'bool', '收到表情时是否以相同表情跟贴。', false),
        scalar('follow_emoji_possibility', '跟贴表情概率', 'prob', '启用跟贴后实际发送的概率。', 0),
        scalar('repeat_possibility', '复读概率', 'prob', '连续收到相同消息时复读的概率。', 0),
        scalar('at_possibility', '随机 At 概率', 'prob', '随机回复中 At 其他成员的概率。', 0),
        scalar('ated_reply_possibility', '被 At 回复概率', 'prob', '被 At 时发送预设回复的概率。', 0),
        listField('ated_reply', '被 At 回复内容池', '添加多条被 At 时可随机发送的文本。'),
        scalar('ated_reply_llm_possibility', '被 At 调用 LLM 概率', 'prob', '被 At 后改为调用 LLM 回复的概率。', 0),
        scalar('llm_possibility', '收到消息调用 LLM 概率', 'prob', '普通消息触发 LLM 回复的概率。', 0),
        scalar('palindrome_reply_possibility', '回文回复概率', 'prob', '触发回文回复的概率。', 0),
        scalar('palindrome_left_possibility', '回文左半边概率', 'prob', '生成回文时使用左半边的概率。', 0),
        listField('palindrome_headers', '回文前缀内容', '每条前缀会同时添加到回文两端。'),
        scalar('poke_possibility', '随机戳一戳概率', 'prob', '收到消息后随机戳一戳的概率。', 0),
      ],
    },
    {
      id: 'schedule', label: '定时回复', shortLabel: '定时',
      description: '按北京时间定时向目标群组发送消息。',
      fields: [
        scalar('do_report', '启用定时回复', 'bool', '关闭后不会执行定时回复规则。', false),
        listField('time_reply', '定时回复规则', '每条规则包含时间（HH:mm:ss）和要发送的内容。'),
      ],
    },
    {
      id: 'llm', label: 'LLM 对话', shortLabel: 'LLM',
      description: 'OpenAI 兼容聊天接口的地址、模型和上下文参数。',
      fields: [
        scalar('llm_settings.url', 'API 地址', 'text', '请填写完整的 /chat/completions 接口地址。', ''),
        scalar('llm_settings.model', '模型 ID', 'text', '服务商提供的模型名称。', ''),
        scalar('llm_settings.apikey', 'API Key', 'secret', '密钥仅用于发起请求，不会显示为明文。', ''),
        scalar('llm_settings.temperature', '温度', 'number', '数值越高，输出越随机。', 0.5),
        scalar('llm_settings.max_tokens', '最大 token 数', 'int', '限制单次回复的最大长度。', 100),
        scalar('llm_settings.background_message_number', '上下文消息数', 'int', '发送给模型的历史消息数量。', 15),
        scalar('llm_settings.prompt', '系统提示词', 'textarea', '用于约束模型角色和回复风格。', ''),
        scalar('llm_settings.multimodal', '支持图像输入', 'bool', '模型支持视觉输入时开启。', false),
        scalar('llm_settings.thinking', '启用思考模式', 'bool', '由服务商模型决定是否生效。', false),
      ],
    },
    {
      id: 'heartflow', label: 'Heartflow 心流', shortLabel: '心流',
      description: '使用小模型判断是否应该回复的权重和阈值。',
      fields: [
        scalar('heartflow_settings.do_heartflow', '启用心流回复', 'bool', '开启后由心流模型决定是否调用主 LLM。', false),
        scalar('heartflow_settings.api_url', '判断模型 API 地址', 'text', 'OpenAI 兼容的聊天接口地址。', ''),
        scalar('heartflow_settings.api_key', 'API Key', 'secret', '心流判断模型的密钥。', ''),
        scalar('heartflow_settings.model', '判断模型 ID', 'text', '用于心流判断的小模型名称。', ''),
        scalar('heartflow_settings.background_message_number', '上下文消息数', 'int', '用于心流判断的历史消息数量。', 15),
        scalar('heartflow_settings.temperature', '温度', 'number', '判断模型的采样温度。', 1),
        scalar('heartflow_settings.willing_weight', '回复意愿权重', 'prob', '回复意愿分量在总分中的权重。', 0.3),
        scalar('heartflow_settings.context_weight', '上下文权重', 'prob', '上下文相关性分量的权重。', 0.3),
        scalar('heartflow_settings.random_weight', '随机权重', 'prob', '随机分量的权重。', 0.1),
        scalar('heartflow_settings.energy_recover_rate', '精力恢复速率', 'prob', '当前版本暂未启用，保留用于未来兼容。', 0.1),
        scalar('heartflow_settings.reply_threshold', '回复阈值', 'prob', '综合分数达到该值时触发回复。', 0.5),
      ],
    },
    {
      id: 'image', label: '图像转述', shortLabel: '图像',
      description: '调用视觉模型将图片或贴图转换为文字描述。',
      fields: [
        scalar('vllm_settings.enable', '启用图像转述', 'bool', '收到图片时是否调用视觉模型。', false),
        scalar('vllm_settings.url', 'API 地址', 'text', '请填写完整的 /chat/completions 接口地址。', ''),
        scalar('vllm_settings.model', '视觉模型 ID', 'text', '服务商提供的视觉模型名称。', ''),
        scalar('vllm_settings.apikey', 'API Key', 'secret', '视觉模型的密钥。', ''),
        scalar('vllm_settings.temperature', '温度', 'number', '数值越高，描述越随机。', 0.5),
        scalar('vllm_settings.max_tokens', '最大 token 数', 'int', '限制图片描述长度。', 100),
        scalar('vllm_settings.background_message_number', '上下文消息数', 'int', '发送给视觉模型的历史消息数量。', 15),
        scalar('vllm_settings.prompt', '图像提示词', 'textarea', '告诉视觉模型应该如何描述图片。', ''),
        scalar('vllm_settings.multimodal', '支持图像输入', 'bool', '视觉模型通常需要开启此项。', true),
        scalar('vllm_settings.thinking', '启用思考模式', 'bool', '由服务商模型决定是否生效。', false),
      ],
    },
  ];

  /* Schemas for all list-shaped settings.  These are intentionally explicit:
   * malformed values are reported at save time instead of silently becoming
   * a JSON string or an unusable configuration. */
  const listDefinitions = {
    target_groups: {
      kind: 'primitive', itemType: 'int', itemLabel: '群号', description: '只处理这些群组；留空表示不限制。',
    },
    random_reply: {
      kind: 'primitive', itemType: 'textarea', itemLabel: '回复内容', description: '每条内容单独保存，触发时随机选择。',
    },
    ated_reply: {
      kind: 'primitive', itemType: 'textarea', itemLabel: '被 At 回复', description: '被 At 时可随机发送的文本。',
    },
    palindrome_headers: {
      kind: 'primitive', itemType: 'text', itemLabel: '回文前缀', description: '前缀会被添加到回文两端。',
    },
    set_reply: {
      kind: 'object', description: '按 QQ 号匹配特定回复。', fields: [
        { key: 'id', label: 'QQ 号', type: 'int', defaultValue: 0, help: '要匹配的用户 QQ 号。' },
        { key: 'reply', label: '回复内容', type: 'textarea', defaultValue: '', help: '发送给该用户的文本。' },
      ],
    },
    set_emoji: {
      kind: 'object', description: '按 QQ 号发送指定表情。', fields: [
        { key: 'id', label: 'QQ 号', type: 'int', defaultValue: 0, help: '要匹配的用户 QQ 号。' },
        { key: 'emoji_id', label: '表情 ID', type: 'int', defaultValue: 0, help: 'OneBot 表情 ID。' },
      ],
    },
    keyword_reply: {
      kind: 'object', description: '关键词命中后从回复列表随机选择。', fields: [
        { key: 'keyword', label: '关键词', type: 'text', defaultValue: '', help: '消息中包含该文本时命中。' },
        { key: 'reply', label: '回复列表', type: 'text-list', defaultValue: [], help: '至少添加一条回复。' },
      ],
    },
    time_reply: {
      kind: 'object', description: '到达指定时间后向目标群组发送文本。', fields: [
        { key: 'time', label: '时间', type: 'time', defaultValue: '17:00:00', help: '格式为 HH:mm:ss。' },
        { key: 'reply', label: '回复内容', type: 'textarea', defaultValue: '', help: '发送给目标群组的文本。' },
      ],
    },
    emoji_threshold_reply: {
      kind: 'object', description: '某种表情达到数量阈值后随机回复。', fields: [
        { key: 'emoji_id', label: '表情 ID', type: 'int', defaultValue: 0, help: '要统计的表情 ID。' },
        { key: 'count', label: '数量阈值', type: 'int', defaultValue: 1, help: '达到该数量时触发。' },
        { key: 'reply', label: '回复列表', type: 'text-list', defaultValue: [], help: '至少添加一条回复。' },
      ],
    },
  };

  const allFields = groups.flatMap(group => group.fields);
  const toast = message => {
    const node = $('#toast');
    node.textContent = message;
    node.classList.add('show');
    window.clearTimeout(toast.timer);
    toast.timer = window.setTimeout(() => node.classList.remove('show'), 3200);
  };
  const markDirty = () => {
    state.dirty = true;
    const indicator = $('#dirty-indicator');
    indicator.textContent = '有未保存的更改';
    indicator.classList.add('visible');
  };
  const clearDirty = () => {
    state.dirty = false;
    const indicator = $('#dirty-indicator');
    indicator.textContent = '';
    indicator.classList.remove('visible');
  };

  function ensureDefaults() {
    allFields.forEach(field => {
      if (get(field.path) === undefined) set(field.path, clone(field.defaultValue));
    });
    Object.keys(listDefinitions).forEach(path => {
      if (get(path) === undefined) set(path, []);
    });
    if (!Array.isArray(state.config.protocol_endpoints)) state.config.protocol_endpoints = [];
    state.endpoints = clone(state.config.protocol_endpoints);
  }

  function parseGroupIds(raw) {
    const text = String(raw ?? '').trim();
    if (!text) return [];
    const values = text.split(/[\s,，、]+/).filter(Boolean);
    const result = [];
    values.forEach(value => {
      if (!/^\d+$/.test(value)) throw new Error(`群号“${value}”必须是正整数`);
      const number = Number(value);
      if (!Number.isSafeInteger(number) || number <= 0) throw new Error(`群号“${value}”超出有效范围`);
      if (!result.includes(number)) result.push(number);
    });
    return result;
  }

  function renderChipList(values, removeAttribute) {
    if (!values.length) return '<span class="chip-empty">暂无群组限制</span>';
    return values.map((value, index) => `<span class="chip"><span>${escapeHtml(value)}</span><button type="button" aria-label="移除群号 ${escapeHtml(value)}" ${removeAttribute}="${index}">×</button></span>`).join('');
  }

  function renderTargetGroups() {
    const container = $('#target-groups');
    const values = Array.isArray(get('target_groups')) ? get('target_groups') : [];
    container.innerHTML = `
      <div class="chip-list">${renderChipList(values, 'data-remove-target-group')}</div>
      <div class="chip-add-row">
        <input id="target-group-input" type="text" inputmode="numeric" placeholder="输入群号，回车或逗号确认">
        <button id="add-target-group" class="secondary" type="button">添加群组</button>
      </div>`;
    $('#add-target-group').addEventListener('click', addTargetGroups);
    $('#target-group-input').addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ',' || event.key === '，') {
        event.preventDefault();
        addTargetGroups();
      }
    });
    $$('[data-remove-target-group]', container).forEach(button => button.addEventListener('click', () => {
      const valuesNow = get('target_groups').slice();
      valuesNow.splice(Number(button.dataset.removeTargetGroup), 1);
      set('target_groups', valuesNow);
      markDirty();
      renderTargetGroups();
    }));
  }

  function addTargetGroups() {
    const input = $('#target-group-input');
    try {
      const additions = parseGroupIds(input.value);
      const values = Array.isArray(get('target_groups')) ? get('target_groups').slice() : [];
      additions.forEach(value => { if (!values.includes(value)) values.push(value); });
      if (additions.length) {
        set('target_groups', values);
        markDirty();
        renderTargetGroups();
      }
    } catch (error) {
      toast(error.message);
    }
  }

  function renderEndpoints() {
    const container = $('#endpoints');
    if (!state.endpoints.length) {
      container.innerHTML = '<div class="empty-endpoints"><strong>还没有协议端</strong><span>点击右上角添加第一个 OneBot V11 WebSocket 端点。</span></div>';
      return;
    }
    container.innerHTML = state.endpoints.map((endpoint, index) => {
      const groupsForEndpoint = Array.isArray(endpoint.target_groups) ? endpoint.target_groups : [];
      return `<article class="endpoint">
        <div class="endpoint-head">
          <div><span class="tag">${escapeHtml(endpoint.protocol || 'onebot_v11')}</span><h3>${escapeHtml(endpoint.id || '未命名端点')}</h3></div>
          <label class="switch" title="启用端点"><input data-endpoint-field="enabled" data-endpoint-index="${index}" type="checkbox" ${endpoint.enabled !== false ? 'checked' : ''}><span></span></label>
        </div>
        <p class="endpoint-note">Bot 端连接地址：<code>ws://${escapeHtml(endpoint.host || '127.0.0.1')}:${escapeHtml(endpoint.port || 3001)}${escapeHtml(endpoint.path || '/')}</code></p>
        <div class="endpoint-fields">
          <label>标识<input data-endpoint-field="id" data-endpoint-index="${index}" value="${escapeHtml(endpoint.id || '')}" placeholder="onebot-1"></label>
          <label>协议<select data-endpoint-field="protocol" data-endpoint-index="${index}"><option value="onebot_v11" ${endpoint.protocol === 'onebot_v11' || !endpoint.protocol ? 'selected' : ''}>OneBot V11</option></select></label>
          <label>主机<input data-endpoint-field="host" data-endpoint-index="${index}" value="${escapeHtml(endpoint.host || '127.0.0.1')}" placeholder="127.0.0.1"></label>
          <label>端口<input data-endpoint-field="port" data-endpoint-index="${index}" type="number" min="1" max="65535" step="1" value="${escapeHtml(endpoint.port ?? 3001)}"></label>
          <label class="endpoint-path">路径<input data-endpoint-field="path" data-endpoint-index="${index}" value="${escapeHtml(endpoint.path || '/')}" placeholder="/"></label>
        </div>
        <div class="endpoint-groups">
          <span class="field-label">处理群组 <small>留空则跟随全局目标群组</small></span>
          <div class="chip-list">${renderChipList(groupsForEndpoint, 'data-remove-endpoint-group')}</div>
          <div class="chip-add-row"><input data-endpoint-group-input="${index}" type="text" inputmode="numeric" placeholder="群号"><button data-add-endpoint-group="${index}" class="secondary" type="button">添加</button></div>
        </div>
        <button class="remove" data-remove-endpoint="${index}" type="button">移除协议端</button>
      </article>`;
    }).join('');
    bindEndpoints();
  }

  function bindEndpoints() {
    $$('[data-endpoint-field]').forEach(input => {
      const update = () => {
        const index = Number(input.dataset.endpointIndex);
        const endpoint = state.endpoints[index];
        if (!endpoint) return;
        const key = input.dataset.endpointField;
        endpoint[key] = input.type === 'checkbox' ? input.checked : (key === 'port' ? (input.value === '' ? '' : Number(input.value)) : input.value);
        markDirty();
      };
      input.addEventListener(input.type === 'checkbox' ? 'change' : 'input', update);
      if (input.tagName === 'SELECT') input.addEventListener('change', update);
    });
    $$('[data-add-endpoint-group]').forEach(button => button.addEventListener('click', () => {
      const index = Number(button.dataset.addEndpointGroup);
      const input = $(`[data-endpoint-group-input="${index}"]`);
      try {
        const additions = parseGroupIds(input.value);
        const endpoint = state.endpoints[index];
        endpoint.target_groups = Array.isArray(endpoint.target_groups) ? endpoint.target_groups : [];
        additions.forEach(value => { if (!endpoint.target_groups.includes(value)) endpoint.target_groups.push(value); });
        if (additions.length) { markDirty(); renderEndpoints(); }
      } catch (error) { toast(error.message); }
    }));
    $$('[data-endpoint-group-input]').forEach(input => input.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ',' || event.key === '，') {
        event.preventDefault();
        $(`[data-add-endpoint-group="${input.dataset.endpointGroupInput}"]`).click();
      }
    }));
    $$('[data-remove-endpoint-group]').forEach(button => button.addEventListener('click', () => {
      const card = button.closest('.endpoint');
      const index = $$('.endpoint').indexOf(card);
      const endpoint = state.endpoints[index];
      if (!endpoint) return;
      endpoint.target_groups.splice(Number(button.dataset.removeEndpointGroup), 1);
      markDirty();
      renderEndpoints();
    }));
    $$('[data-remove-endpoint]').forEach(button => button.addEventListener('click', () => {
      const index = Number(button.dataset.removeEndpoint);
      state.endpoints.splice(index, 1);
      markDirty();
      renderEndpoints();
    }));
  }

  function scalarInput(field, value) {
    const safeValue = escapeHtml(value);
    if (field.type === 'bool') {
      return `<label class="toggle-setting"><span class="toggle-copy"><strong>${escapeHtml(field.label)}</strong><small>${escapeHtml(field.help || '')}</small></span><span class="switch"><input data-scalar-path="${escapeHtml(field.path)}" data-scalar-type="bool" type="checkbox" ${value ? 'checked' : ''}><span></span></span></label>`;
    }
    if (field.type === 'textarea') {
      return `<label class="setting setting-wide"><span><strong>${escapeHtml(field.label)}</strong><small>${escapeHtml(field.path)}</small></span><textarea data-scalar-path="${escapeHtml(field.path)}" data-scalar-type="textarea" rows="4">${safeValue}</textarea><em>${escapeHtml(field.help || '')}</em></label>`;
    }
    let inputType = 'text';
    let attributes = '';
    if (field.type === 'secret') inputType = 'password';
    if (field.type === 'prob') attributes = 'inputmode="decimal" min="0" max="1" step="0.01"';
    if (field.type === 'number') attributes = 'inputmode="decimal" step="0.1"';
    if (field.type === 'int') attributes = 'inputmode="numeric" step="1"';
    return `<label class="setting"><span><strong>${escapeHtml(field.label)}</strong><small>${escapeHtml(field.path)}</small></span><input data-scalar-path="${escapeHtml(field.path)}" data-scalar-type="${escapeHtml(field.type)}" type="${inputType}" value="${safeValue}" ${attributes}><em>${escapeHtml(field.help || '')}</em></label>`;
  }

  function listSummary(item, definition) {
    if (definition.kind === 'primitive') {
      const value = item == null ? '' : String(item).replace(/\s+/g, ' ').trim();
      return value || '（空内容）';
    }
    return definition.fields.map(field => {
      const value = item && item[field.key];
      if (field.type === 'text-list') return `${field.label} ${Array.isArray(value) ? `${value.length} 条` : '未设置'}`;
      return `${field.label} ${value == null || value === '' ? '未设置' : String(value).replace(/\s+/g, ' ').trim()}`;
    }).join(' · ');
  }

  function renderListControl(field) {
    const definition = listDefinitions[field.path];
    const values = Array.isArray(get(field.path)) ? get(field.path) : [];
    const items = values.length ? values.map((item, index) => `<li class="list-item"><span class="list-index">${index + 1}</span><span class="list-summary">${escapeHtml(listSummary(item, definition))}</span><span class="list-actions"><button type="button" class="list-edit" data-list-edit="${escapeHtml(field.path)}" data-list-index="${index}">编辑</button><button type="button" class="list-delete" data-list-delete="${escapeHtml(field.path)}" data-list-index="${index}">删除</button></span></li>`).join('') : '<li class="list-empty">还没有项目，点击“添加项”开始配置。</li>';
    return `<div class="setting setting-list"><div class="list-heading"><span><strong>${escapeHtml(field.label)}</strong><small>${escapeHtml(field.path)}</small></span><button type="button" class="secondary list-add" data-list-add="${escapeHtml(field.path)}">＋ 添加项</button></div><p class="list-help">${escapeHtml(field.help || definition.description || '')}</p><ul class="list-items">${items}</ul></div>`;
  }

  function renderSettings() {
    const tabs = $('#settings-tabs');
    tabs.innerHTML = groups.map(group => `<button type="button" class="settings-tab ${group.id === state.activeTab ? 'active' : ''}" data-tab="${escapeHtml(group.id)}"><span>${escapeHtml(group.shortLabel || group.label)}</span><small>${escapeHtml(group.label)}</small></button>`).join('');
    const panes = $('#settings');
    panes.innerHTML = groups.map(group => `<section class="settings-pane ${group.id === state.activeTab ? 'active' : ''}" data-pane="${escapeHtml(group.id)}"><div class="pane-intro"><h3>${escapeHtml(group.label)}</h3><p>${escapeHtml(group.description)}</p></div><div class="settings-grid">${group.fields.map(field => field.type === 'list' ? renderListControl(field) : scalarInput(field, get(field.path))).join('')}</div></section>`).join('');
    $$('.settings-tab', tabs).forEach(button => button.addEventListener('click', () => {
      state.activeTab = button.dataset.tab;
      $$('.settings-tab', tabs).forEach(tab => tab.classList.toggle('active', tab === button));
      $$('.settings-pane', panes).forEach(pane => pane.classList.toggle('active', pane.dataset.pane === state.activeTab));
    }));
    $$('[data-scalar-path]', panes).forEach(input => {
      const update = () => {
        const type = input.dataset.scalarType;
        let value = input.type === 'checkbox' ? input.checked : input.value;
        if (type === 'prob' || type === 'number' || type === 'int') value = input.value === '' ? '' : Number(input.value);
        set(input.dataset.scalarPath, value);
        markDirty();
      };
      input.addEventListener(input.type === 'checkbox' ? 'change' : 'input', update);
    });
    $$('[data-list-add]', panes).forEach(button => button.addEventListener('click', () => openListModal(button.dataset.listAdd, -1)));
    $$('[data-list-edit]', panes).forEach(button => button.addEventListener('click', () => openListModal(button.dataset.listEdit, Number(button.dataset.listIndex))));
    $$('[data-list-delete]', panes).forEach(button => button.addEventListener('click', () => {
      const path = button.dataset.listDelete;
      const index = Number(button.dataset.listIndex);
      const values = get(path);
      if (!Array.isArray(values)) return;
      if (!window.confirm('确定删除这一项吗？')) return;
      values.splice(index, 1);
      markDirty();
      renderSettings();
    }));
  }

  function editorFieldMarkup(field, value) {
    const safe = escapeHtml(value);
    if (field.type === 'text-list') {
      const values = Array.isArray(value) ? value : [];
      const rows = values.map(item => `<div class="nested-row"><textarea data-nested-value rows="2">${escapeHtml(item)}</textarea><button type="button" class="list-delete" data-nested-remove>删除</button></div>`).join('');
      return `<div class="editor-field nested-editor" data-editor-key="${escapeHtml(field.key)}"><span><strong>${escapeHtml(field.label)}</strong><small>${escapeHtml(field.help || '')}</small></span><div class="nested-rows">${rows || '<p class="nested-empty">还没有回复，请添加一条。</p>'}</div><button type="button" class="secondary nested-add" data-nested-add>＋ 添加回复</button></div>`;
    }
    if (field.type === 'textarea') return `<label class="editor-field"><span><strong>${escapeHtml(field.label)}</strong><small>${escapeHtml(field.help || '')}</small></span><textarea data-editor-key="${escapeHtml(field.key)}" data-editor-type="textarea" rows="4">${safe}</textarea></label>`;
    const inputType = field.type === 'int' ? 'number' : field.type === 'time' ? 'time' : 'text';
    const attrs = field.type === 'int' ? 'inputmode="numeric" step="1"' : (field.type === 'time' ? 'step="1"' : '');
    return `<label class="editor-field"><span><strong>${escapeHtml(field.label)}</strong><small>${escapeHtml(field.help || '')}</small></span><input data-editor-key="${escapeHtml(field.key)}" data-editor-type="${escapeHtml(field.type)}" type="${inputType}" value="${safe}" ${attrs}></label>`;
  }

  function defaultListItem(definition) {
    if (definition.kind === 'primitive') return definition.itemType === 'int' ? 0 : '';
    return definition.fields.reduce((item, field) => {
      item[field.key] = clone(field.defaultValue);
      return item;
    }, {});
  }

  function openListModal(path, index) {
    const definition = listDefinitions[path];
    if (!definition) return;
    const values = Array.isArray(get(path)) ? get(path) : [];
    const item = index >= 0 && values[index] !== undefined ? clone(values[index]) : defaultListItem(definition);
    state.modal = { path, index, definition };
    $('#list-modal-title').textContent = index >= 0 ? `编辑${pathLabel(path)}` : `添加${pathLabel(path)}`;
    const fields = definition.kind === 'primitive' ? [{ key: 'value', label: definition.itemLabel, type: definition.itemType, defaultValue: definition.itemType === 'int' ? 0 : '', help: definition.description }] : definition.fields;
    $('#list-form').innerHTML = fields.map(field => editorFieldMarkup(field, definition.kind === 'primitive' ? item : item[field.key])).join('');
    bindNestedEditors();
    $('#list-modal').hidden = false;
    const first = $('[data-editor-key]', $('#list-form'));
    if (first) first.focus();
  }

  function pathLabel(path) {
    const labels = { random_reply: '随机回复', ated_reply: '被 At 回复', palindrome_headers: '回文前缀', keyword_reply: '关键词规则', set_reply: '特定用户回复', set_emoji: '特定用户表情', time_reply: '定时回复', emoji_threshold_reply: '表情阈值规则' };
    return labels[path] || path;
  }

  function bindNestedEditors() {
    const form = $('#list-form');
    $$('[data-nested-add]', form).forEach(button => button.addEventListener('click', () => {
      const rows = $('.nested-rows', button.closest('.nested-editor'));
      const empty = $('.nested-empty', rows);
      if (empty) empty.remove();
      const row = document.createElement('div');
      row.className = 'nested-row';
      row.innerHTML = '<textarea data-nested-value rows="2" placeholder="输入回复内容"></textarea><button type="button" class="list-delete" data-nested-remove>删除</button>';
      rows.appendChild(row);
      $('[data-nested-value]', row).focus();
    }));
    $$('[data-nested-remove]', form).forEach(button => button.addEventListener('click', () => {
      const row = button.closest('.nested-row');
      const rows = row.parentElement;
      row.remove();
      if (!rows.children.length) rows.innerHTML = '<p class="nested-empty">还没有回复，请添加一条。</p>';
    }));
  }

  function readModalItem() {
    const { definition } = state.modal;
    const fields = definition.kind === 'primitive' ? [{ key: 'value', type: definition.itemType }] : definition.fields;
    const result = {};
    fields.forEach(field => {
      if (field.type === 'text-list') {
        result[field.key] = $$('[data-nested-value]', $(`[data-editor-key="${field.key}"]`)).map(input => input.value);
        return;
      }
      const input = $(`[data-editor-key="${field.key}"]`, $('#list-form'));
      let value = input ? input.value : '';
      if (field.type === 'int') value = value === '' ? '' : Number(value);
      result[field.key] = value;
    });
    return definition.kind === 'primitive' ? result.value : result;
  }

  function closeModal() {
    state.modal = null;
    $('#list-modal').hidden = true;
    $('#list-form').innerHTML = '';
  }

  function validateInteger(value, label, positive = false) {
    if (!Number.isSafeInteger(value) || (positive && value <= 0)) return `${label}必须是${positive ? '正' : ''}整数`;
    return null;
  }

  function validateTime(value) {
    if (typeof value !== 'string' || !/^\d{2}:\d{2}:\d{2}$/.test(value)) return '时间必须使用 HH:mm:ss 格式';
    const [hour, minute, second] = value.split(':').map(Number);
    if (hour > 23 || minute > 59 || second > 59) return '时间超出有效范围';
    return null;
  }

  function validateList(path, values) {
    const definition = listDefinitions[path];
    if (!Array.isArray(values)) return `${path} 必须是列表`;
    for (let index = 0; index < values.length; index += 1) {
      const item = values[index];
      if (definition.kind === 'primitive') {
        if (definition.itemType === 'int') {
          const error = validateInteger(item, `${path}[${index}]`, true);
          if (error) return error;
        } else if (typeof item !== 'string' || !item.trim()) {
          return `${path}[${index}] 不能为空`;
        }
        continue;
      }
      if (!item || typeof item !== 'object' || Array.isArray(item)) return `${path}[${index}] 必须是对象`;
      for (const field of definition.fields) {
        const value = item[field.key];
        if (field.type === 'int') {
          const error = validateInteger(value, `${path}[${index}].${field.key}`, true);
          if (error) return error;
        } else if (field.type === 'text-list') {
          if (!Array.isArray(value) || !value.length || value.some(reply => typeof reply !== 'string' || !reply.trim())) return `${path}[${index}].${field.key} 至少需要一条非空回复`;
        } else if (field.type === 'time') {
          const error = validateTime(value);
          if (error) return `${path}[${index}].${field.key}：${error}`;
        } else if (typeof value !== 'string' || !value.trim()) {
          return `${path}[${index}].${field.key} 不能为空`;
        }
      }
    }
    return null;
  }

  function validateConfig() {
    try {
      state.config.target_groups = parseGroupIds((state.config.target_groups || []).join(','));
    } catch (error) { return { ok: false, error: error.message }; }
    for (const field of allFields) {
      const value = get(field.path);
      if (field.type === 'list') continue;
      if (field.type === 'bool' && typeof value !== 'boolean') return { ok: false, error: `${field.path} 必须是开关值` };
      if (field.type === 'prob' && (!Number.isFinite(value) || value < 0 || value > 1)) return { ok: false, error: `${field.path} 必须在 0～1 之间` };
      if (field.type === 'int' && !Number.isSafeInteger(value)) return { ok: false, error: `${field.path} 必须是整数` };
      if (field.type === 'number' && !Number.isFinite(value)) return { ok: false, error: `${field.path} 必须是数字` };
    }
    for (const path of Object.keys(listDefinitions)) {
      if (path === 'target_groups') continue;
      const error = validateList(path, get(path));
      if (error) return { ok: false, error };
    }
    if (!Array.isArray(state.endpoints)) return { ok: false, error: '协议端配置必须是列表' };
    for (let index = 0; index < state.endpoints.length; index += 1) {
      const endpoint = state.endpoints[index];
      if (!endpoint || typeof endpoint !== 'object') return { ok: false, error: `协议端 ${index + 1} 格式错误` };
      if (typeof endpoint.id !== 'string' || !endpoint.id.trim()) return { ok: false, error: `协议端 ${index + 1} 缺少标识` };
      if (endpoint.protocol !== 'onebot_v11') return { ok: false, error: `协议端 ${index + 1} 暂只支持 OneBot V11` };
      if (typeof endpoint.host !== 'string' || !endpoint.host.trim()) return { ok: false, error: `协议端 ${index + 1} 主机不能为空` };
      if (!Number.isSafeInteger(endpoint.port) || endpoint.port < 1 || endpoint.port > 65535) return { ok: false, error: `协议端 ${index + 1} 端口无效` };
      if (typeof endpoint.path !== 'string' || !endpoint.path.startsWith('/')) return { ok: false, error: `协议端 ${index + 1} 路径必须以 / 开头` };
      if (typeof endpoint.enabled !== 'boolean') return { ok: false, error: `协议端 ${index + 1} 启用状态无效` };
      try { endpoint.target_groups = parseGroupIds((endpoint.target_groups || []).join(',')); } catch (error) { return { ok: false, error: `协议端 ${index + 1}：${error.message}` }; }
    }
    return { ok: true };
  }

  async function saveConfig() {
    state.config.protocol_endpoints = clone(state.endpoints);
    const validation = validateConfig();
    if (!validation.ok) { toast(`保存前检查：${validation.error}`); return; }
    // Validation normalizes endpoint group chips to integer IDs.
    state.config.protocol_endpoints = clone(state.endpoints);
    const button = $('#save');
    button.disabled = true;
    button.textContent = '保存中…';
    try {
      const response = await fetch('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(state.config) });
      const payload = await response.json();
      if (!response.ok || !payload.success) throw new Error(payload.message || '服务器拒绝了配置');
      state.config = payload.config || state.config;
      ensureDefaults();
      renderEndpoints();
      renderTargetGroups();
      renderSettings();
      clearDirty();
      toast('配置已保存');
    } catch (error) {
      toast(`保存失败：${error.message}`);
    } finally {
      button.disabled = false;
      button.textContent = '保存全部配置';
    }
  }

  function setupModal() {
    $$('[data-close-modal]').forEach(button => button.addEventListener('click', closeModal));
    $('#list-form').addEventListener('submit', event => {
      event.preventDefault();
      if (!state.modal) return;
      const value = readModalItem();
      const path = state.modal.path;
      const values = Array.isArray(get(path)) ? get(path).slice() : [];
      values[state.modal.index < 0 ? values.length : state.modal.index] = value;
      const error = validateList(path, values);
      if (error) { toast(`请检查：${error}`); return; }
      set(path, values);
      markDirty();
      closeModal();
      renderSettings();
    });
    $('#list-modal').addEventListener('keydown', event => { if (event.key === 'Escape') closeModal(); });
  }

  function setupAdvancedJson() {
    $('#refresh-json').addEventListener('click', () => { $('#json').value = JSON.stringify(state.config, null, 2); });
    $('#apply-json').addEventListener('click', () => {
      try {
        const parsed = JSON.parse($('#json').value);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('根对象必须是 JSON 对象');
        const previous = state.config;
        state.config = parsed;
        if (!Array.isArray(state.config.protocol_endpoints)) state.config.protocol_endpoints = [];
        state.endpoints = clone(state.config.protocol_endpoints);
        ensureDefaults();
        const validation = validateConfig();
        if (!validation.ok) { state.config = previous; state.endpoints = clone(previous.protocol_endpoints || []); throw new Error(validation.error); }
        markDirty();
        renderEndpoints();
        renderTargetGroups();
        renderSettings();
        toast('JSON 已校验并载入表单，请点击保存');
      } catch (error) { toast(`JSON 无法应用：${error.message}`); }
    });
  }

  $('#add-endpoint').addEventListener('click', () => {
    state.endpoints.push({ id: `onebot-${state.endpoints.length + 1}`, protocol: 'onebot_v11', host: '127.0.0.1', port: 3001 + state.endpoints.length, path: '/', enabled: true, target_groups: [] });
    markDirty();
    renderEndpoints();
  });
  $('#save').addEventListener('click', saveConfig);
  setupModal();
  setupAdvancedJson();

  (async () => {
    try {
      const response = await fetch('/api/config');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      if (!payload.success) throw new Error(payload.message || '无法读取配置');
      state.config = payload.config || {};
      ensureDefaults();
      renderEndpoints();
      renderTargetGroups();
      renderSettings();
      clearDirty();
    } catch (error) {
      toast(`读取配置失败：${error.message}`);
      $('#settings').innerHTML = `<div class="load-error"><strong>配置加载失败</strong><span>${escapeHtml(error.message)}</span></div>`;
    }
  })();
});
