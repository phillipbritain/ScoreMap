# Workspace-based Application Insights, Azure Monitor alerts and monthly budget for ScoreMap.
# Data lands in the existing scoremap-logs workspace (platform.tf), keeping its 0.15 GB daily cap
# and 30-day retention to stay within the free 5 GB/month tier.

resource "azurerm_application_insights" "app" {
  name                = "${var.app_name}-insights"
  location            = data.azurerm_resource_group.app.location
  resource_group_name = data.azurerm_resource_group.app.name
  workspace_id        = azapi_resource.logs.id
  application_type    = "web"
  retention_in_days   = 30
  # Keep IP masking on: App Insights derives city and country at ingestion, then drops the IP.
  ip_masking_enabled = true

  lifecycle {
    prevent_destroy = true
  }
}

resource "azurerm_monitor_action_group" "urgent" {
  name                = "${var.app_name}-urgent"
  resource_group_name = data.azurerm_resource_group.app.name
  short_name          = "scoremap"

  email_receiver {
    name                    = "owner-email"
    email_address           = var.alert_email
    use_common_alert_schema = true
  }

  azure_app_push_receiver {
    name          = "owner-azure-app"
    email_address = var.alert_email
  }
}

resource "azurerm_monitor_scheduled_query_rules_alert_v2" "new_exceptions" {
  name                      = "${var.app_name}-new-exceptions"
  display_name              = "ScoreMap new server exceptions"
  description               = "Fires when a server exception not seen in the prior 24 hours is logged."
  resource_group_name       = data.azurerm_resource_group.app.name
  location                  = data.azurerm_resource_group.app.location
  scopes                    = [azapi_resource.logs.id]
  severity                  = 1
  evaluation_frequency      = "PT5M"
  window_duration           = "PT5M"
  query_time_range_override = "P1D"
  auto_mitigation_enabled   = true
  skip_query_validation     = true

  criteria {
    query = <<-KQL
      let recent = AppExceptions
      | where TimeGenerated > ago(5m)
      | where ClientType != "Browser"
      | extend Fingerprint = coalesce(nullif(ProblemId, ""), nullif(ExceptionType, ""), OuterMessage);
      let prior = AppExceptions
      | where TimeGenerated between (ago(24h) .. ago(5m))
      | where ClientType != "Browser"
      | extend Fingerprint = coalesce(nullif(ProblemId, ""), nullif(ExceptionType, ""), OuterMessage)
      | distinct Fingerprint;
      recent
      | where Fingerprint !in (prior)
    KQL

    time_aggregation_method = "Count"
    operator                = "GreaterThan"
    threshold               = 0

    failing_periods {
      minimum_failing_periods_to_trigger_alert = 1
      number_of_evaluation_periods             = 1
    }
  }

  action {
    action_groups = [azurerm_monitor_action_group.urgent.id]
  }

  depends_on = [azurerm_application_insights.app]
}

resource "azurerm_monitor_scheduled_query_rules_alert_v2" "failed_revision" {
  name                    = "${var.app_name}-failed-revision"
  display_name            = "ScoreMap failed revision or crashing container"
  description             = "Fires when Azure Container Apps logs a failed revision, image pull failure, or crashing container."
  resource_group_name     = data.azurerm_resource_group.app.name
  location                = data.azurerm_resource_group.app.location
  scopes                  = [azapi_resource.logs.id]
  severity                = 1
  evaluation_frequency    = "PT5M"
  window_duration         = "PT5M"
  auto_mitigation_enabled = true
  skip_query_validation   = true

  criteria {
    query = <<-KQL
      ContainerAppSystemLogs_CL
      | where ContainerAppName_s == "${var.app_name}"
      | where Reason_s in ("RevisionFailed", "ContainerCrashing", "ImagePullBackOff", "ErrImagePull", "CrashLoopBackOff", "BackOff", "OOMKilled")
         or Log_s has_any ("RevisionFailed", "CrashLoopBackOff", "ErrImagePull", "ImagePullBackOff", "Back-off restarting failed container", "OOMKilled")
    KQL

    time_aggregation_method = "Count"
    operator                = "GreaterThan"
    threshold               = 0

    failing_periods {
      minimum_failing_periods_to_trigger_alert = 1
      number_of_evaluation_periods             = 1
    }
  }

  action {
    action_groups = [azurerm_monitor_action_group.urgent.id]
  }
}

resource "azurerm_monitor_scheduled_query_rules_alert_v2" "error_burst" {
  name                    = "${var.app_name}-error-burst"
  display_name            = "ScoreMap error burst"
  description             = "Fires when exceptions, error logs, or HTTP 5xx responses burst in a 5-minute window."
  resource_group_name     = data.azurerm_resource_group.app.name
  location                = data.azurerm_resource_group.app.location
  scopes                  = [azapi_resource.logs.id]
  severity                = 2
  evaluation_frequency    = "PT5M"
  window_duration         = "PT5M"
  auto_mitigation_enabled = true
  skip_query_validation   = true

  criteria {
    query = <<-KQL
      union isfuzzy=true
        (AppExceptions),
        (AppTraces | where SeverityLevel >= 3),
        (AppRequests | where Success == false and toint(ResultCode) >= 500)
    KQL

    time_aggregation_method = "Count"
    operator                = "GreaterThanOrEqual"
    threshold               = 10

    failing_periods {
      minimum_failing_periods_to_trigger_alert = 1
      number_of_evaluation_periods             = 1
    }
  }

  action {
    action_groups = [azurerm_monitor_action_group.urgent.id]
  }

  depends_on = [azurerm_application_insights.app]
}

resource "azurerm_monitor_metric_alert" "cpu_anomaly" {
  name                = "${var.app_name}-cpu-anomaly"
  resource_group_name = data.azurerm_resource_group.app.name
  scopes              = [azapi_resource.app.id]
  description         = "Fires when ScoreMap CPU usage rises outside its learned baseline."
  severity            = 2
  frequency           = "PT5M"
  window_size         = "PT15M"

  dynamic_criteria {
    metric_namespace         = "Microsoft.App/containerApps"
    metric_name              = "UsageNanoCores"
    aggregation              = "Average"
    operator                 = "GreaterThan"
    alert_sensitivity        = "Medium"
    evaluation_total_count   = 4
    evaluation_failure_count = 3
  }

  action {
    action_group_id = azurerm_monitor_action_group.urgent.id
  }
}

resource "azurerm_monitor_metric_alert" "memory_anomaly" {
  name                = "${var.app_name}-memory-anomaly"
  resource_group_name = data.azurerm_resource_group.app.name
  scopes              = [azapi_resource.app.id]
  description         = "Fires when ScoreMap memory usage rises outside its learned baseline."
  severity            = 2
  frequency           = "PT5M"
  window_size         = "PT15M"

  dynamic_criteria {
    metric_namespace         = "Microsoft.App/containerApps"
    metric_name              = "WorkingSetBytes"
    aggregation              = "Average"
    operator                 = "GreaterThan"
    alert_sensitivity        = "Medium"
    evaluation_total_count   = 4
    evaluation_failure_count = 3
  }

  action {
    action_group_id = azurerm_monitor_action_group.urgent.id
  }
}

resource "azurerm_monitor_metric_alert" "traffic_anomaly" {
  name                = "${var.app_name}-traffic-anomaly"
  resource_group_name = data.azurerm_resource_group.app.name
  scopes              = [azapi_resource.app.id]
  description         = "Fires when ScoreMap request volume moves outside its learned baseline."
  severity            = 3
  frequency           = "PT5M"
  window_size         = "PT15M"

  dynamic_criteria {
    metric_namespace         = "Microsoft.App/containerApps"
    metric_name              = "Requests"
    aggregation              = "Total"
    operator                 = "GreaterOrLessThan"
    alert_sensitivity        = "Medium"
    evaluation_total_count   = 4
    evaluation_failure_count = 3
  }

  action {
    action_group_id = azurerm_monitor_action_group.urgent.id
  }
}

resource "azurerm_consumption_budget_resource_group" "monthly" {
  name              = "${var.app_name}-monthly-budget"
  resource_group_id = data.azurerm_resource_group.app.id
  amount            = 5
  time_grain        = "Monthly"

  time_period {
    start_date = var.budget_start_date
  }

  notification {
    enabled        = true
    threshold      = 80
    operator       = "GreaterThanOrEqualTo"
    threshold_type = "Actual"
    contact_emails = [var.alert_email]
    contact_groups = [azurerm_monitor_action_group.urgent.id]
  }

  notification {
    enabled        = true
    threshold      = 100
    operator       = "GreaterThanOrEqualTo"
    threshold_type = "Actual"
    contact_emails = [var.alert_email]
    contact_groups = [azurerm_monitor_action_group.urgent.id]
  }

  notification {
    enabled        = true
    threshold      = 100
    operator       = "GreaterThanOrEqualTo"
    threshold_type = "Forecasted"
    contact_emails = [var.alert_email]
    contact_groups = [azurerm_monitor_action_group.urgent.id]
  }

  lifecycle {
    ignore_changes = [time_period]
  }
}
