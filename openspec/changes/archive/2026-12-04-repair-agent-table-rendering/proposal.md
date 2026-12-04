## Why

原始表格标记进入婚礼助手回复时，前端可能把列拆成独立文本行，导致场地对比错位。

## What Changes

- 在回复渲染时识别原始标记后的完整 Markdown 表格行，兼容缺失结束标记的回复。

## Capabilities

### New Capabilities

- `agent-reply-rendering`：婚礼助手回复中的表格渲染。

### Modified Capabilities

无。

## Impact

影响婚礼助手的新回复及浏览器保存的历史回复。
