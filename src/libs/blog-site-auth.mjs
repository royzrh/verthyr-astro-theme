// React identifies components by their constructor. Keep the same constructor
// across Redux authentication updates, or mounting it starts login repeatedly.
const components = new WeakMap()
export function siteAuthComponent(backend, createClass, h, getToken, onFailure) {
  if (!components.has(backend)) components.set(backend, createClass({
    componentDidMount() {
      if (!this.props.inProgress && !this.props.error) void getToken().then(token => this.props.onLogin({token})).catch(onFailure)
    },
    componentDidUpdate(previous) {
      if (this.props.error && this.props.error !== previous.error) {
        const error = this.props.error
        onFailure(new Error(error.message || error.get?.('message') || '后台身份校验失败，请重新登录或使用GitHub登录。'))
      }
    },
    render() {
      return h('p', {role: 'status', style: {padding: '24px'}}, this.props.error ? '无法完成登录，请重试。' : '正在打开后台…')
    },
  }))
  return components.get(backend)
}
