# Sourced before mvnw. On macOS, selects the Java version the build targets when
# it is installed, so a newer default JDK is not picked up.
PROJECT_JAVA_VERSION=25
if [ -x /usr/libexec/java_home ] && project_java_home=$(/usr/libexec/java_home -v "$PROJECT_JAVA_VERSION" 2>/dev/null); then
	export JAVA_HOME="$project_java_home"
fi
