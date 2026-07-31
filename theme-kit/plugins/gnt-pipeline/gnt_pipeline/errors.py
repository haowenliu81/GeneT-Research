"""Public, sanitized error hierarchy for the adapter."""


class GntPipelineError(Exception):
    code = "pipeline_error"
    public_message = "罕见病分析服务调用失败。"

    def __init__(self, message=None, *, public_message=None, code=None):
        super().__init__(message or public_message or self.public_message)
        if public_message:
            self.public_message = public_message
        if code:
            self.code = code


class ContractError(GntPipelineError):
    code = "invalid_request"
    public_message = "罕见病分析请求不完整或文件角色不正确。"


class WorkspaceFileError(GntPipelineError):
    code = "invalid_workspace_file"
    public_message = "上传文件不存在、格式不正确，或不在当前会话工作区内。"


class PipelineApiError(GntPipelineError):
    code = "pipeline_unavailable"
    public_message = "罕见病分析服务暂时不可用，请稍后重试。"


class PipelineTimeoutError(GntPipelineError):
    code = "pipeline_timeout"
    public_message = "罕见病分析运行超时，任务可能仍在服务器执行。"

