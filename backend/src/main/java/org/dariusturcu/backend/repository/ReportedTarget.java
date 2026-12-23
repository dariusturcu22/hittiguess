package org.dariusturcu.backend.repository;

import org.dariusturcu.backend.model.moderation.ContentReportTargetType;

/** A target that has reports, as one row of the grouped queue query. */
public interface ReportedTarget {

    ContentReportTargetType getTargetType();

    Long getTargetId();
}
